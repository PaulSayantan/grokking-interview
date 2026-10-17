export const meta = {
  name: 'clarity-pilot-topic',
  description: 'One clarity-pilot topic through the full loop: brief -> writer -> adversarial verifier + web fact-check -> repair',
  phases: [
    { title: 'Brief', detail: 'absorb ledger/MCQs/next-topic into a compact brief' },
    { title: 'Write', detail: 'whole-file clarity rewrite + prompts.yaml, written incrementally' },
    { title: 'Verify', detail: 'adversarial verifier + web fact-checker in parallel' },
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

// WHICH MODEL WRITES. `args.engine: 'pi'` hands the two prose-producing stages (write,
// repair) to an external model through the `pi` CLI; brief, verify and fact-check stay
// on the workflow's own model, so the reviewer is a DIFFERENT model from the writer.
// Workflow agents cannot call a non-Claude model directly, so a thin driver agent writes
// the task to disk, launches `pi` in the background, polls for its exit marker, and
// reports. The driver is forbidden to touch the prose itself.
const ENGINE = A.engine || 'claude'
const PI_MODEL = A.piModel || 'kiro/gpt-5-6-sol'
const PI_THINKING = A.piThinking || 'max'
const PI_MAX_HOURS = A.piMaxHours || 6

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

// The owner's explicit sentence-level instruction for this wave. It OVERRIDES the VOICE
// block's "C13 never licenses shortening sentences for their own sake": short sentences
// are now the goal. What does not change is fact safety — a split may never drop a
// condition, a hedge or a number.
const SIMPLE_ENGLISH = [
  '# SENTENCE STYLE — the owner\'s instruction for this wave (binding)',
  '',
  'The owner asked for this in their own words: explain each topic in **smaller, crisp, easy-to-understand sentences, in easy English that is grammatically correct**, using the right writing skills.',
  '',
  'What that means in practice:',
  '- **One idea per sentence.** If a sentence carries two claims, split it. Aim for an average of about 15 words and treat 25 words as a ceiling you need a reason to cross.',
  '- **Plain, everyday words first.** Use the technical term when it is the right term, but explain it in plain words the first time it appears.',
  '- **Active voice, clear subject.** Say who or what does the action. "The load balancer sends the request", not "the request is sent".',
  '- **Correct grammar and punctuation.** Complete sentences, matching tenses, consistent spelling (this domain is American English). No sentence fragments used for drama.',
  '- **Short paragraphs.** Three to five sentences. Start each with the point, then support it.',
  '- **Concrete before abstract.** Lead with an example or a number, then name the general rule it shows.',
  '',
  'Writing skills to apply: the authoritative standard is ' + SKILL + ' (C1–C13). C13 and the VOICE block above are the plain-English and no-machine-tells rules; follow both.',
  '',
  '**Two structural overrides from the owner — these WIN over SKILL.md S2 and S6:**',
  '- **The opening must set context.** Directly under the H1, write 3 to 5 short sentences that say plainly what this topic is, what the reader will learn (name the main areas in plain words, drawn from the H2 sections), and why it matters for what comes next. A plain "This topic teaches..." opener is WANTED here, even though S2 normally discourages it. A scenario-only opener that never says what the topic covers is the failure the owner rejected on topic 1.',
  '- **No reading map.** Do not add a "Reading map" callout or any time-to-read / where-to-start block, even though S6 normally requires one. If your brief lists a missing reading map as a defect, ignore that item. `clarity_report.py` will print an S2 or S6 flag for this; that flag is expected and is not a failure.',
  '',
  '**The one thing short sentences must never cost — fact safety.** When you split a long sentence, carry EVERY condition, qualifier, hedge and number into the new sentences. "X is usually Y under load" must not become "X is Y." Removing "usually", "often", "can" or "under load" invents a fact even though no number changed. If a sentence cannot be shortened without losing a condition, keep it longer.',
].join('\n')

// ---------------------------------------------------------------- 1. brief
//
// args.skipBrief lets the orchestrator reuse an existing OUT/brief.md after a crash
// (a network drop killed a run mid-flight once, leaving a complete brief behind but
// losing its structured summary). Only pass it after checking the file is complete.

phase('Brief')

const brief = A.skipBrief
  ? { brief_path: OUT + '/brief.md', reused: true }
  : await agent(
  [
    WHY,
    '',
    '# YOUR TASK: build the writer brief for ' + DOMAIN + ' topic ' + POS + ' of ' + COUNT + ' — `' + SLUG + '`',
    '',
    'You are the orientation pass. A writer agent will rewrite this topic, and it must NOT have to read the heavy sources itself — that is what killed five previous attempts. Absorb them and hand over something compact.',
    '',
    '**Read:**',
    '- ' + LEDGER + ' — the continuity ledger. Find this topic `plan[]` row, its `depends_on`, its `seam_to_next` block (pattern + seam + seam_strength), any `known_defects` entries naming this file, `canonical_terms` where this topic is the `defined_in` teaching site, `running_example` and its current state, `claims_established`, `approximations_open`, `assumed_prior_knowledge`, and anything under `owed`.',
    '- ' + TDIR + '/questions.yaml — **do not summarise every question.** Extract only: the distinct `ref` anchors, and for each anchor a one-line note on what its questions actually test. That is what the prose must keep supporting, and it is the concrete meaning of "no information loss".',
    '- ' + ROOT + '/topics/' + DOMAIN + '/README.md — confirm row order and the next topic slug.',
    '- The NEXT topic concepts.md — its H2 list and enough prose to confirm the seam payoff genuinely exists there.',
    '',
    '**Write ' + OUT + '/brief.md** (aim for under 1,200 words) containing, in this order:',
    '1. This topic in one line: what it teaches and where it sits.',
    '2. **Anchors table**: each `## H2` verbatim, its slug, MCQ count, and one line on what those MCQs test.',
    '3. **Terms**: which canonical terms this topic is the teaching site for (with the ledger gloss), and which terms it must merely REFERENCE because an earlier topic owns them. Include the banned variants.',
    '4. **Running example**: its state as of this topic, and whether this topic establishes or reuses it.',
    '5. **Known defects to fix**, quoted from the ledger, with the line numbers in the current file.',
    '6. **The cliffhanger seam**: the pattern, the exact seam, the next topic slug and title, the payoff anchor, and the verbatim sentence(s) from the next topic that prove the payoff is really there.',
    '7. **Inherited loop**: what the previous topic cliffhanger left open that this topic must settle (for topic 1, state that there is none).',
    '8. **Facts to watch**: every number, version, size and citation in the current file, listed, flagged for whether it needs web verification. ' + SIZENOTE,
    '9. **The C12 floor**: the ledger `assumed_prior_knowledge` list verbatim (the domain entry bar — what the writer may name without teaching it), plus a short list of places in the CURRENT file where a claim leans on something the file never explains: a mechanism named only as a cause, a citation standing in for the requirement it cites, a magnitude gestured at rather than given. Also run `python3 scripts/clarity_report.py --file ' + FILE + '` and report its `c12_punt_hits` figure and, if non-zero, quote the line. These are the gaps the rewrite has to CLOSE, not carry forward.',
    '',
    'Write the file early and refine it. Keep the structured output short.',
  ].join('\n'),
  {
    label: 'brief:' + SLUG,
    phase: 'Brief',
    effort: 'high',
    schema: {
      type: 'object',
      properties: {
        brief_path: { type: 'string' },
        brief_words: { type: 'integer' },
        h2_count: { type: 'integer' },
        anchors_with_mcqs: { type: 'integer' },
        teaching_site_terms: { type: 'array', items: { type: 'string' } },
        known_defects: { type: 'array', items: { type: 'string' } },
        seam: { type: 'string', description: 'pattern + seam + payoff anchor + proof it exists in the next topic' },
        facts_needing_web: { type: 'integer' },
        concerns: { type: 'array', items: { type: 'string' } },
      },
      required: ['brief_path', 'brief_words', 'h2_count', 'seam', 'facts_needing_web'],
    },
  }
    )

log('Brief ' + (A.skipBrief ? 'REUSED from disk' : 'done') + ' for ' + SLUG + (brief ? ' (' + brief.brief_words + ' words)' : ' FAILED'))

// ---------------------------------------------------------------- 2. write

// ---------------------------------------------------------------- the pi driver
//
// Runs one prose stage on PI_MODEL via the `pi` CLI. The driver agent is plumbing only:
// it writes the task verbatim, launches pi detached (a 10-minute Bash cap would kill a
// long `--thinking max` run otherwise), polls an exit marker in short sleeps so no single
// tool call goes long, retries pi ONCE if the expected files are missing, then reports
// from pi's own JSON report. It must never write or edit the prose.
function viaPi(stage, taskPrompt, expectedFiles, opts) {
  const task = OUT + '/' + stage + '-task.md'
  const log = OUT + '/' + stage + '-pi.log'
  const exit = OUT + '/' + stage + '-pi.exit'
  const report = OUT + '/' + stage + '-report.json'
  const keys = Object.keys(opts.schema.properties)
  const fullTask = [
    taskPrompt,
    '',
    '# HOW YOU ARE RUNNING',
    '',
    'You are running headless through the `pi` CLI with read, write, edit and bash tools, working directory ' + ROOT + '. Nobody will answer questions mid-run, so make every judgement call yourself and record it in your report.',
    '',
    '**When every file above is written, write ' + report + '** — a single JSON object with exactly these keys: ' + keys.map(k => '`' + k + '`').join(', ') + '. Strings where the brief asks for text, integers where it asks for counts, arrays where it asks for lists. This report replaces a structured-output tool you do not have, so it must be valid JSON.',
  ].join('\n')

  return agent([
    '# YOU ARE A DRIVER, NOT A WRITER',
    '',
    'Your only job is to run the `' + stage + '` stage of a content rewrite on a different model (' + PI_MODEL + ') through the `pi` CLI, wait for it, and report what it produced. **You must not write, edit, summarise or "improve" any of its output files yourself** — the owner asked for this stage to be done by ' + PI_MODEL + ', and an output you touched is an output it did not write. If pi fails, you report failure; you do not fill the gap.',
    '',
    '## Steps',
    '',
    '1. `mkdir -p ' + OUT + '`. Then write the TASK below **verbatim, byte for byte** to `' + task + '` with your Write tool. Do not edit it, trim it or reformat it.',
    '2. Remove any stale markers: `rm -f ' + exit + ' ' + report + '`.',
    '3. Launch pi DETACHED so your Bash call returns at once:',
    '   ```',
    '   cd ' + ROOT + ' && nohup sh -c \'pi -p --no-session --model ' + PI_MODEL + ' --thinking ' + PI_THINKING + ' "$(cat ' + task + ')" > ' + log + ' 2>&1; echo $? > ' + exit + '\' >/dev/null 2>&1 &',
    '   ```',
    '4. Poll until `' + exit + '` exists. Use Bash calls of the form `for i in 1 2 3; do [ -f ' + exit + ' ] && break; sleep 170; done; ls -la ' + exit + ' 2>/dev/null; tail -c 400 ' + log + '` — never a single sleep longer than 170 seconds. Give up after ' + PI_MAX_HOURS + ' hours total and report a timeout.',
    '5. When it exits: read the exit code and check that every expected file exists and is non-empty: ' + expectedFiles.map(f => '`' + OUT + '/' + f + '`').join(', ') + '.',
    '6. **If pi exited non-zero OR any expected file is missing or empty, relaunch it ONCE** (steps 2–4 again; it will see its partial files and should continue from them). If the second run also fails, return what you know with the failure stated plainly.',
    '7. Read `' + report + '`. Return its fields in your structured output. Where a key is missing or not valid JSON, say so in that field rather than inventing a value. For any integer field you cannot read, run `python3 scripts/clarity_report.py --file ' + OUT + '/' + expectedFiles[0] + '` and use the real measured figure, or 0 with the reason stated.',
    '',
    'Keep your structured output SHORT — paths, counts, pi\'s own verdicts. Never paste a file into it.',
    '',
    '---',
    '',
    '# TASK (write this verbatim to ' + task + ')',
    '',
    fullTask,
  ].join('\n'), { ...opts, effort: 'low' })
}

phase('Write')

// The writer returned an EMPTY response (0 output tokens, no tool call, stopReason
// 'stop') on two consecutive runs of system-design topic 1, both at effort 'xhigh' with a
// ~13.5K-char prompt; the brief, verifier and fact-checker never did. So: 'high', and one
// retry on a null result before the loop is allowed to fall through to verify.
const WRITER_PROMPT = [
    WHY, '', CONSTRAINTS, '', FACTS, '', ANTISTALL, '', VOICE, '', SIMPLE_ENGLISH,
    '',
    '# YOUR TASK: rewrite ' + DOMAIN + ' topic ' + POS + ' of ' + COUNT + ' — `' + SLUG + '`',
    '',
    '**Read exactly these three things, in this order, and nothing else:**',
    '1. ' + SKILL + ' — the authoritative standard. Read it fully. Open a file under ' + DIR + '/references/ ONLY when you want a concrete example of a rule; the rules themselves are all in SKILL.md.',
    '2. ' + OUT + '/brief.md — your brief. It already carries the ledger, the MCQ anchors, the terms, the defects and the cliffhanger seam. **Trust it. Do not re-read the ledger or questions.yaml.**',
    '3. ' + FILE + ' — the file you are rewriting.',
    '',
    'If ' + OUT + '/factcheck-notes.md exists from an earlier attempt, read it too: it carries a re-derived arithmetic table and primary-source verdicts on the ORIGINAL, so you inherit settled numbers instead of re-checking them.',
    '',
    'This is a WHOLE-FILE rewrite. Every `## H2` stays byte-identical; everything between them is yours.',
    '',
    '## Write these files, in this order',
    '',
    '1. **' + OUT + '/concepts.md** — start it with the H1 and the first section, then add ONE SECTION PER Write/Edit CALL. Do not compose the whole file in your head first.',
    '2. **' + OUT + '/prompts.yaml** — the sidecar. Field spec is in SKILL.md and ' + ROOT + '/docs/content-schema.md: five allowed kinds, four closure tiers, at most one prompt per anchor, the per-topic cap, tier C needs success_criterion, tier D needs answer_shape, plus the `cliffhanger` block using the pattern your brief specifies.',
    '3. **' + OUT + '/audit.md** — every fact, number, version, citation, identifier, caveat and code example in the original and where each survives. Then **ADDED CLAIMS**: every claim you added, quoted, each marked SOURCED (with source) / HEDGED / UNVERIFIED. Be self-incriminating; a verifier will find what you omit.',
    '4. **' + OUT + '/ledger-append.yaml** — your proposed `topics[]` entry: terms defined, claims established, the loop you opened, approximations left open, anything owed onward.',
    '',
    '## Requirements',
    '',
    '- **Zero information loss.** Every anchor in the brief must still support the MCQs listed against it.',
    '- **Zero dumbing down.** Every expert claim, edge case and number stays.',
    '- **C13 — plain English, no machine tells.** Every ban in the VOICE block above is binding. Before you finish, run `python3 scripts/clarity_report.py --file ' + OUT + '/concepts.md` and bring `c13_em_dashes_per_1k` under 4, every `c13_*` ban count to zero or to a settled hit you can defend, and list kept adverbs with reasons in audit.md.',
    '- **The REGISTER SWAP is the binding gate.** Read each section first paragraph and its last back to back; if a reader could tell which is which from vocabulary and clause depth alone, the deep tier failed. Apply it to yourself before finishing. Sample THREE paragraphs per section, not two — A the opener, B the deep beat FIRST body paragraph, C its last — and fail if EITHER pair is distinguishable. A previous writer scored itself 11/11 PASS while the two densest paragraphs in the file sat in B, unmeasured.',
    '- **C12 — the closure ladder, and it is the reason this pass exists.** Enumerate the closure set (each H2 first body line, each section exit sentence problem, every KEY-TAKEAWAY and WARNING assertion, the opener question, and every prompt expected answer). For each, ask "why?" up to three times. Every step must be closed BY THIS FILE, or terminate in one of exactly three floors: a claim the ledger records as already established, an entry on `assumed_prior_knowledge`, or a requirement the file STATES (a bare citation is provenance, not explanation — "per the OCI spec, X" is an unclosed step wearing a citation). Report the table: claim, depth reached, floor. Zero unclosed steps.',
    '- **Prompts are provocation, never carriage.** Delete every prompt and the topic must still teach itself completely. No tier-C `success_criterion` may carry the definition, magnitude or condition of anything the prose uses as a REASON. No caveat, boundary or number may exist only in prompts.yaml. Same test for the cliffhanger: it withholds the NEXT topic payoff, never a link in this topic own chain.',
    '- Give each term you are the teaching site for its plain-words definition and its single bold, here.',
    '- Fix the known defects listed in your brief.',
    '- **Verify, and report real output:** H2 text unchanged (read_headings); prompts.yaml parses; every prompt ref and in-file answer_in resolves; the cliffhanger payoff anchor resolves in the next topic.',
    '- **Do NOT stage anything into topics/.** The orchestrator runs the gates and owns what lands. Leave your work in ' + OUT + '.',
  ].join('\n')

const WRITER_OPTS = {
    label: 'write:' + SLUG,
    phase: 'Write',
    effort: 'high',
    schema: {
      type: 'object',
      properties: {
        files_written: { type: 'array', items: { type: 'string' } },
        h2_verification: { type: 'string' },
        word_delta: { type: 'string' },
        register_swap: { type: 'string', description: 'All THREE lists (A opener / B deep-beat FIRST paragraph / C deep-beat last), quoted briefly, plus your honest verdict on BOTH pairs. Reporting only two lists is itself a finding.' },
        closure_ladder: { type: 'string', description: 'The C12 table: each closure-set claim, the depth its why-ladder reached, and its floor (ledger / prior / stated). Name any step you could NOT close.' },
        punt_hits: { type: 'integer', description: 'c12_punt_hits from `clarity_report.py --file` on YOUR rewritten file' },
        prompts_subordinate: { type: 'string', description: 'Confirm the topic still teaches itself with every prompt deleted, and name the closure-set claim each tier-C/D prompt interrogates' },
        added_claims_count: { type: 'integer' },
        unsourced_or_hedged: { type: 'array', items: { type: 'string' } },
        known_defects_fixed: { type: 'array', items: { type: 'string' } },
        cliffhanger: { type: 'string' },
        prompts_summary: { type: 'string' },
        standard_gaps: { type: 'array', items: { type: 'string' } },
      },
      required: ['files_written', 'h2_verification', 'word_delta', 'register_swap', 'closure_ladder', 'punt_hits', 'prompts_subordinate', 'added_claims_count', 'cliffhanger', 'prompts_summary'],
    },
}

// On engine 'pi' the driver already relaunches pi once on a failed run, so this outer
// retry only fires if the DRIVER itself died.
const WRITER_FILES = ['concepts.md', 'prompts.yaml', 'audit.md', 'ledger-append.yaml']
const runWriter = (o) => ENGINE === 'pi'
  ? viaPi('write', WRITER_PROMPT, WRITER_FILES, o)
  : agent(WRITER_PROMPT, o)

log('Writer engine for ' + SLUG + ': ' + (ENGINE === 'pi' ? PI_MODEL + ' (thinking ' + PI_THINKING + ')' : 'workflow model'))
let written = await runWriter(WRITER_OPTS)
if (written === null) {
  log('Writer returned nothing for ' + SLUG + '; retrying once')
  written = await runWriter({ ...WRITER_OPTS, label: 'write-retry:' + SLUG })
}
if (written === null) {
  log('Writer failed twice for ' + SLUG + '; stopping before verify so no agent reviews an absent file')
  return { slug: SLUG, position: POS, brief, written: null, verify: null, factcheck: null, repair: null, failed: 'writer' }
}

log('Writer done for ' + SLUG)

// ---------------------------------------------------------------- 3. verify

phase('Verify')

const SUM = JSON.stringify(written, null, 1)

const [verify, factcheck] = await parallel([
  () =>
    agent(
      [
        WHY, '', CONSTRAINTS, '', FACTS, '', ANTISTALL, '', VOICE, '', SIMPLE_ENGLISH,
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

const REPAIR_PROMPT = [
    WHY, '', CONSTRAINTS, '', FACTS, '', ANTISTALL, '', VOICE, '', SIMPLE_ENGLISH,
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
  ].join('\n')

const REPAIR_OPTS = {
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

const REPAIR_FILES = ['final-concepts.md', 'final-prompts.yaml', 'final-ledger-append.yaml', 'repair-log.md']
const repair = ENGINE === 'pi'
  ? await viaPi('repair', REPAIR_PROMPT, REPAIR_FILES, REPAIR_OPTS)
  : await agent(REPAIR_PROMPT, REPAIR_OPTS)

return { slug: SLUG, position: POS, brief, written, verify, factcheck, repair }
