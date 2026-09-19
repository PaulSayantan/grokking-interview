export const meta = {
  name: 'clarity-verify-repair',
  description: 'Verify an EXISTING clarity draft (OUT/concepts.md + prompts.yaml) with the adversarial verifier + web fact-checker, then repair',
  phases: [
    { title: 'Verify', detail: 'adversarial verifier + web fact-checker in parallel, on the existing draft' },
    { title: 'Repair', detail: 'apply confirmed findings, write the final files' },
  ],
}

// Repo root. Pass `args.root` when invoking this workflow, or edit the
// fallback for your clone. The fallback is deliberately not a real path so a
// misconfigured run fails loudly instead of reading the wrong tree.
const ROOT = (typeof args !== 'undefined' && args && args.root)
  || '/path/to/interview-prep'
const DIR = ROOT + '/.claude/skills/clarity-standard'
const SKILL = DIR + '/SKILL.md'

const A = args || {}
// DOMAIN is parameterized (default docker, backward-compatible with the 16-topic pilot).
const DOMAIN = A.domain || 'docker'
const COUNT = A.count || 16               // topics in the domain's plan, for "N of M" framing
const TRAPS = A.traps ||                   // domain-specific fact-check traps (see the web pass)
  'a container described as "just a process" without qualification; copy-on-write conflated with the writable layer; whether an image digest is of the manifest or the index; docker stop grace timing; and whether a stated base-image size is compressed or on-disk.'
const SIZENOTE = A.sizeNote ||             // domain-specific 'facts to watch' hint
  'Docker image sizes drift with base-image releases, so any stated size needs a pinned tag or a hedge.'
const SOURCES = A.sources ||               // domain-specific primary sources for the web fact-check
  'Primary sources only: **official Docker docs**, the **OCI image-spec and runtime-spec**, containerd/runc docs and release notes, and Linux kernel docs for namespaces/cgroups/overlayfs. Never a blog, never StackOverflow, never recollection.'
// A domain over ~25 topics is sharded by catalog group: pass `args.ledger` as the shard
// path (e.g. docs/continuity/system-design.core.yaml); the default is the unsharded file.
const LEDGER = A.ledger ? ROOT + '/' + A.ledger : ROOT + '/docs/continuity/' + DOMAIN + '.yaml'

const SLUG = A.slug
const POS = A.position
const OUT = A.out
const TDIR = ROOT + '/topics/' + DOMAIN + '/' + SLUG
const FILE = TDIR + '/concepts.md'

// ---------------------------------------------------------------- shared framing (SHORT on purpose)

const WHY = [
  '# Why this work exists',
  '',
  'Repo ' + ROOT + ', domain `' + DOMAIN + '`. Students reported the study content is **informative but hard to understand and exhausting to read**. The user instruction:',
  '',
  '> "the concepts can be an expert level ideas and knowledge, but the explanation of the same shouldn\'t be complex. Re-think on how these can be explained clearly. Emphasis on Clarity."',
  '',
  '**Two axes, never conflated.** Difficulty of the IDEA stays exactly where it is — senior/staff grade; simplifying, softening or dropping an edge case is FAILURE. Complexity of the EXPLANATION comes down everywhere, including the deepest passages — explaining a hard concept in hard language is also failure.',
  '',
  'The feedback was then sharpened, and this is the bar that outranks the rest:',
  '',
  '> "the explanations shouldn\'t be clumsy or lazy that students have to ponder on the internet again to understand the concept from other different sources."',
  '',
  '**A topic is understandable from the file alone.** That is rule **C12** in the standard, and it is the one most likely to be violated by accident: plainer sentences make it easy to move a hard link out of the prose and into a citation, a footnote or a think-prompt. Prompts, References and the cliffhanger may all send a reader BEYOND the file. None of them may stand in for an explanation the file owes. **Length is not the constraint** — the user has accepted ~80% growth explicitly. Closing a gap is never bloat.',
  '',
  'Root diagnosis: **writing quality degrades monotonically down the depth stack.** A Beginner tier gets an analogy; an Advanced tier gets dense unreadable prose. The prose is worst exactly where the material is hardest, which is where readers quit.',
  '',
  'The test is always the same: take the base prose as it is and lower the EXPLANATION complexity to near zero at zero information loss — improve it without bloating it or dumbing it down.',
].join('\n')

const CONSTRAINTS = [
  '# HARD repo constraints (violating one is a build failure)',
  '',
  '- **`## H2` text is an MCQ anchor target.** 28,064 questions carry a ref of the form concepts.md#anchor; 100% resolve. **Never rename, merge, split or delete an H2** — reproduce every one byte-identically. Adding `### H3` is safe and expected. `topics/.anchors.lock` enforces it: additions pass, modifications and removals FAIL.',
  '- Four callout types only, case-sensitive, first line of the blockquote: TIP, WARNING, INTERVIEW, KEY-TAKEAWAY. One H1 per file. Diagrams are **mermaid only**, never ASCII.',
  '- Check anchors with the repo own code:',
  '    import sys, pathlib; sys.path.insert(0, "scripts")',
  '    from validate_content import read_headings   # pathlib.Path in; objects have .level .text .line .slug',
  '- **No reading-time ceiling** — the user chose "let files grow". Reading minutes are reported, not gated. Padding is still a defect.',
  '- Never run git add / commit / checkout / stash / branch. Reading history is fine.',
].join('\n')

const FACTS = [
  '# Fact safety — the failure you are most likely to reproduce',
  '',
  'Commit 268a063 ran a no-web pedagogy pass over 59 files and **silently downgraded verified facts while every gate stayed green**. It was caught only by a later web-enabled pass reading the DIFF. It then happened again four times on this effort own proof rewrites — and **not one of those changed a number, a version or a citation**, which is why nothing mechanical saw them:',
  '',
  '- "Go passes context.Context explicitly as the first argument" became "so a missing one is a compile error" (false — context.Background() compiles and orphans spans).',
  '- "on some JVMs" became "on a 32-bit JVM" (JLS 17.7 conditions it on the implementation, not word size).',
  '- incrementAndGet "calls compareAndSet" (since JDK 8 it calls Unsafe.getAndAddInt).',
  '- x86 TSO lost its qualifier and gained "nothing else can".',
  '',
  '> **The unit of verification is the DIFF, not the file. Any sentence whose subject, verb or object differs from the original is a NEW CLAIM — marker word or not.**',
  '',
  'The marker grep is a net, not a gate. Every claim you ADD is guilty until sourced or hedged. **If you cannot source a condition, KEEP the hedge and record a content gap** — never invent the condition.',
].join('\n')

const ANTISTALL = [
  '# CRITICAL — how not to get killed by the watchdog',
  '',
  'A previous attempt at this exact task **failed five consecutive times.** Every attempt died during ORIENTATION: it made only Read and Bash calls, never a single Write, because it was ingesting a 14,720-word standard plus a 75 KB questions.yaml plus a 512-line target file and then going quiet to think. A 180-second gap with no tool call is read as a hang and the agent is killed. The fix was this brief plus splitting the standard into SKILL.md (~13,000 words) and a `references/` directory you open only for an example — so the budget exists, but it is not large.',
  '',
  '**Therefore:**',
  '1. **Read ONLY what your task lists.** Do not go exploring. In particular do not read a whole questions.yaml — the brief already carries what you need from it.',
  '2. **Produce a file within your first few tool calls**, even a rough one, then refine it with Edit. Never plan silently for minutes.',
  '3. **Build long files across MANY small Write/Edit calls** — one section at a time. Each call is a heartbeat.',
  '4. **Keep your structured output SHORT.** Paths, counts, brief findings. Never paste a file into it.',
].join('\n')

const VOICE = [
  '# C13 — plain English, no machine tells (this is a hard rule, not a preference)',
  '',
  'The user instruction for this wave: *"use proper English writing skills and avoid AI slop while auditing and re-authoring the documentation."* SKILL.md rule **C13** encodes it, folded from two public checklists (stop-slop, no-ai-slop). Write as one competent engineer explaining to another. Concretely:',
  '',
  '- **Never** a binary contrast ("it is not X; it is Y", "not just X but Y", "the question isn\'t X, it\'s Y"). State Y. A live misconception goes in a `[!WARNING]` in the reader\'s words and is corrected there — that is the only home for "not X".',
  '- **Never** throat-clearing or faux insight: "here\'s the thing", "the key insight is", "what most people miss", "at its core", "it is worth noting", "in other words", "put simply". Delete the phrase, keep the sentence.',
  '- **Never** a colon reveal ("The detail that makes it work: fencing tokens."), a kicker ("That\'s it." "Full stop."), a negative listing ("Not a cache. Not a queue. A log."), or a trailing `-ing` analysis (", highlighting the importance of…"). Write the consequence as a sentence.',
  '- **Never** these words in prose (code identifiers and product names exempt): delve, foster, leverage, utilize, facilitate, empower, streamline, robust, cutting-edge, paradigm, game-changer, tapestry, realm, beacon, multifaceted, meticulous, intricate, paramount, transformative, elevate, embark, supercharge, harness, ever-evolving, seamless, holistic, pivotal, crucial, vital role, testament to, underscores, showcases. Replace with the fact or the number.',
  '- Empty adverbs (actually, truly, simply, really, essentially, fundamentally, literally, basically, importantly, crucially, obviously, clearly, interestingly, surprisingly, notably) go unless the sentence changes meaning without them; list every one you keep, with the reason.',
  '- **Em dashes: at most 4 per 1,000 prose words** (the base file runs about 12). Use commas, periods and parentheses. A dash may stay only where it closes a payload and a comma would be ambiguous.',
  '- **At most one rhetorical question per H2**, never self-answered in the next sentence. A question the reader should sit with belongs in prompts.yaml.',
  '- Vary sentence length; no three consecutive sentences of the same length; no paragraph ending on an aphorism or a punchy fragment. End on the last concrete point.',
  '- Active voice with the actor named. An inanimate subject may take a mechanical verb ("the leader replicates") and never a human one ("the design decides", "the trade-off emerges"). Address the reader as "you"; never "we".',
  '- American spelling throughout (this domain is American: optimize, behavior, serialize).',
  '',
  'C13 never licenses shortening sentences for their own sake, removing a hedge (C9 owns hedges), or deleting a [!WARNING] that states a misconception before correcting it. A colon after a bolded term introducing its definition is a C2 gloss, not a reveal.',
  '',
  '`python3 scripts/clarity_report.py --file <path>` reports every `c13_*` count and FLAGS em dashes above 4/1k. Run it on your output before you finish and fix what it finds; the verifier runs it too.',
].join('\n')

// The draft under review already exists in OUT (concepts.md, prompts.yaml, audit.md,
// ledger-append.yaml, brief.md). This workflow only runs the two independent passes and
// the repair. `written` is a stub so the verifier's WRITER SUMMARY block still renders.
const written = {
  note: 'The draft was produced by a repair agent after the writer stage returned empty twice. It has NOT been independently verified. audit.md and run1/repair-log.md are the author\'s own account; treat them as claims, not findings.',
  files: [OUT + '/concepts.md', OUT + '/prompts.yaml', OUT + '/audit.md', OUT + '/ledger-append.yaml'],
}

// ---------------------------------------------------------------- 3. verify

phase('Verify')

const SUM = JSON.stringify(written, null, 1)

const [verify, factcheck] = await parallel([
  () =>
    agent(
      [
        WHY, '', CONSTRAINTS, '', FACTS, '', ANTISTALL, '', VOICE,
        '',
        '# YOUR TASK: adversarially verify this rewrite. You did not write it.',
        '',
        'Session 44 proved one pass is insufficient, and this effort own proof rewrite proved a writer cannot audit itself — its 36-item self-audit missed a false claim it had introduced.',
        '',
        '**Read:** ' + OUT + '/concepts.md, prompts.yaml, audit.md, ledger-append.yaml, brief.md. **Original:** `git show HEAD:topics/' + DOMAIN + '/' + SLUG + '/concepts.md`. Open it — do not trust audit.md.',
        '',
        'Checks, hardest first:',
        '1. **REGISTER SWAP (binding).** Per section, sample THREE paragraphs — A the opener, B the deep beat FIRST body paragraph, C its last — and test BOTH pairs (A vs B, A vs C). Can you tell which is which from vocabulary and clause depth alone? Judge the DEEPEST passages hardest — the predictable failure is a lovely opener above an expert passage that reads exactly like the unimproved original. **Do not accept the writer own report:** on the first pilot topic a writer scored itself 11/11 PASS because it sampled only A and C, while the two densest paragraphs in the file — a 46-word and a 42-word sentence — sat in B. Quote sentences.',
        '2. **C12 — CLOSURE (re-run it independently; this is the reason the whole pass exists).** The bar the reader feedback set: *"the explanations shouldn\'t be clumsy or lazy that students have to ponder on the internet again to understand the concept from other different sources."* Take the closure set yourself (each H2 first body line, each exit sentence problem, every KEY-TAKEAWAY and WARNING, the opener question, every prompt expected answer). Ask "why?" up to three times per claim. **Name every step the FILE does not close** — each one must instead terminate in a claim the ledger records as established, an entry on the ledger `assumed_prior_knowledge` list, or a requirement the file STATES. A bare citation standing in for the requirement it cites is an unclosed step. Then the subordination test: **read the file with every prompt and the cliffhanger deleted — is any claim now unfollowable?** If a tier-C `success_criterion` carries a definition, magnitude or condition the prose uses as a reason, that is a blocker and the fix is the prose sentence, not a better prompt. Do not accept the writer `closure_ladder` table; build your own and say where they differ.',
        '3. **Anti-dumbing-down.** Hard claims softened, edge cases dropped, numbers vagued, nuance hedged away. Any instance is a blocker.',
        '4. **MCQ survivability.** Read ' + TDIR + '/questions.yaml. **Can every question still be answered from the rewritten prose?** This is the concrete test of no-information-loss and the reason the anchors are frozen. Name any question that lost its support.',
        '5. **UNDISCLOSED ADDED CLAIMS.** Align sentences old-to-new yourself. Find claims missing from audit.md — especially ones with NO marker word, the class that defeated the grep four times. Say whether each is true, false or unverifiable, and how you know.',
        '6. **Information inventory.** Independently diff numbers with units, versions, citations, inline-code identifiers, table rows, code fences, mermaid blocks, callouts.',
        '7. **H2 integrity.** Verify byte-identical H2 text with read_headings; confirm every questions.yaml ref still resolves.',
        '8. **prompts.yaml.** Parse it. Kinds/tiers/caps, one prompt per anchor, every ref and answer_in resolves, payoff resolves in the genuine next topic and that topic really contains it. Cliffhanger form limits, with measured figures.',
        '9. **Continuity.** Canonical terms honoured? Running example reused rather than duplicated? Does ledger-append accurately describe the file?',
        '10. **Bloat.** Growth carrying information, or just chattier? Quote any padding.',
        '11. **C13 — machine tells (binding).** Run `python3 scripts/clarity_report.py --file ' + OUT + '/concepts.md` and read every `c13_*` hit yourself: binary contrasts, throat-clearing, colon reveals, kickers, negative listings, banned words, weasel attributions, trailing -ing, em dashes over 4/1k, more than one rhetorical question in an H2, three same-length sentences in a row, paragraphs ending on an aphorism, inanimate subjects doing human verbs, "we", British spellings. Quote each with its line. A writer that does not see its own tics is exactly why you are here.',
        '',
        'Scratch to ' + OUT + '/verify-notes.md. Structured output compact.',
        '',
        '## WRITER SUMMARY', SUM,
      ].join('\n'),
      {
        label: 'verify:' + SLUG,
        phase: 'Verify',
        effort: 'max',
        schema: {
          type: 'object',
          properties: {
            verdict: { type: 'string' },
            register_swap_result: { type: 'string', enum: ['PASS', 'FAIL', 'PARTIAL'] },
            register_swap_evidence: { type: 'string' },
            dumbing_down: { type: 'string' },
            mcq_survivability: { type: 'string' },
            findings: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  severity: { type: 'string', enum: ['blocker', 'high', 'medium', 'low'] },
                  category: { type: 'string' },
                  problem: { type: 'string' },
                  evidence: { type: 'string' },
                  fix: { type: 'string' },
                },
                required: ['severity', 'category', 'problem', 'evidence', 'fix'],
              },
            },
            undisclosed_added_claims: { type: 'array', items: { type: 'string' } },
            survives: { type: 'array', items: { type: 'string' } },
          },
          required: ['verdict', 'register_swap_result', 'register_swap_evidence', 'dumbing_down', 'mcq_survivability', 'findings', 'undisclosed_added_claims', 'survives'],
        },
      }
    ),
  () =>
    agent(
      [
        WHY, '', FACTS, '', ANTISTALL,
        '',
        '# YOUR TASK: web fact-check every fact-shaped line in this rewrite',
        '',
        'You have web access. **Use it.** This is the gate that would have caught Session 44, and it only works if you actually open primary sources.',
        '',
        '**Read:** ' + OUT + '/concepts.md, ' + OUT + '/audit.md, and the "Facts to watch" section of ' + OUT + '/brief.md. **Original:** `git show HEAD:topics/' + DOMAIN + '/' + SLUG + '/concepts.md`.',
        '',
        SOURCES + '',
        '',
        'Check: every number with a unit or bound (image sizes, layer counts, timeouts, defaults) — and whether it changed from the original; every version claim, including that the behaviour is attributed to the right version; every spec citation, quoting the line; every entry in audit.md ADDED CLAIMS plus any added causal claim missing from it; and anything marked UNVERIFIED or hedged.',
        '',
        'Domain-specific traps to press on: ' + TRAPS,
        '',
        '**Never fabricate a citation** — no primary source means UNVERIFIABLE plus a recommended hedge. Prefer softening to a correct range over asserting a different precise number. Re-derive arithmetic. Scratch to ' + OUT + '/factcheck-notes.md.',
      ].join('\n'),
      {
        label: 'factcheck:' + SLUG,
        phase: 'Verify',
        effort: 'high',
        schema: {
          type: 'object',
          properties: {
            checks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  claim: { type: 'string' },
                  verdict: { type: 'string', enum: ['CONFIRMED', 'WRONG', 'IMPRECISE', 'UNVERIFIABLE'] },
                  source: { type: 'string' },
                  correction: { type: 'string' },
                },
                required: ['claim', 'verdict'],
              },
            },
            regressions_vs_original: { type: 'array', items: { type: 'string' } },
            summary: { type: 'string' },
          },
          required: ['checks', 'regressions_vs_original', 'summary'],
        },
      }
    ),
])

// ---------------------------------------------------------------- 4. repair

phase('Repair')

const repair = await agent(
  [
    WHY, '', CONSTRAINTS, '', FACTS, '', ANTISTALL, '', VOICE,
    '',
    '# YOUR TASK: apply the verified findings and write the final files',
    '',
    'A writer produced the rewrite; an adversarial verifier and a web fact-checker attacked it. Apply what is real, reject what is not, leave nothing silent.',
    '',
    '**Read:** ' + OUT + '/concepts.md, prompts.yaml, audit.md, ledger-append.yaml, brief.md, and the original via `git show HEAD:topics/' + DOMAIN + '/' + SLUG + '/concepts.md`. You are the last chance to catch information loss.',
    '',
    '**Write:** ' + OUT + '/final-concepts.md, ' + OUT + '/final-prompts.yaml, ' + OUT + '/final-ledger-append.yaml, ' + OUT + '/repair-log.md.',
    '',
    'Rules:',
    '- **Every blocker and high finding must be fixed or explicitly rejected with a stated reason.**',
    '- **Every WRONG or IMPRECISE fact-check verdict must be applied** using the correction given. For UNVERIFIABLE, keep or restore the hedge.',
    '- A fix must not undo the clarity gain. If it makes a passage dense again, find a third phrasing that is both true and plain.',
    '- A fix must not reintroduce a C13 tell. After editing, run `python3 scripts/clarity_report.py --file ' + OUT + '/final-concepts.md`; the em-dash figure must stay under 4/1k and every `c13_*` ban count must be zero or settled in repair-log.md.',
    '- Re-verify after editing: H2 byte-identical, prompts.yaml parses, every anchor resolves, payoff resolves in the next topic.',
    '- **Do NOT stage into topics/.** The orchestrator runs gates and commits.',
    '',
    '## ADVERSARIAL VERIFIER', JSON.stringify(verify, null, 1),
    '',
    '## WEB FACT-CHECKER', JSON.stringify(factcheck, null, 1),
  ].join('\n'),
  {
    label: 'repair:' + SLUG,
    phase: 'Repair',
    effort: 'xhigh',
    schema: {
      type: 'object',
      properties: {
        files_written: { type: 'array', items: { type: 'string' } },
        findings_applied: { type: 'array', items: { type: 'string' } },
        findings_rejected: { type: 'array', items: { type: 'string' } },
        facts_corrected: { type: 'array', items: { type: 'string' } },
        final_deltas: { type: 'string' },
        residual_risks: { type: 'array', items: { type: 'string' } },
        verdict: { type: 'string' },
      },
      required: ['files_written', 'findings_applied', 'findings_rejected', 'facts_corrected', 'final_deltas', 'residual_risks', 'verdict'],
    },
  }
)

return { slug: SLUG, position: POS, verify, factcheck, repair }
