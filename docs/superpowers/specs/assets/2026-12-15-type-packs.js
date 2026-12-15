/* Typography alternatives for the Grokking Interview reading surface.
   Each alt names four roles: ui (chrome, buttons, MCQ options), body (prose),
   head (h1-h3), mono (code, micro-labels, number badges).
   px = body size at the "M" reader size; every alt is tuned so its x-height
   reads about the same as today's 18px Inter. */
(function () {
  var SANS = ', ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
  var SERIF = ', ui-serif, Georgia, "Times New Roman", serif';
  var MONO = ', ui-monospace, SFMono-Regular, Menlo, monospace';
  var INTER = '"Inter"' + SANS;
  var JB = '"JetBrains Mono"' + MONO;
  var LIGS_OFF = '"calt" 0, "liga" 0';

  window.TYPE_ALTS = [
    {
      id: 'inter', n: 1, kind: 'Sans · current', name: 'Inter + JetBrains Mono',
      tagline: 'What ships today, unchanged.',
      why: 'The control. Neutral, compact, very legible UI sans with the house mono.',
      best: 'Zero migration cost; already self-hosted.',
      watch: 'Generic: indistinguishable from most dev tools. I / l / 1 collide.',
      gf: ['Inter:opsz,wght@14..32,300..800', 'JetBrains+Mono:wght@400..700'],
      ui: INTER, body: INTER, head: INTER, mono: JB,
      px: 18, lh: 1.7, bodyW: 400, bodyWDark: 400, headW: 650, h3W: 620,
      track: '-0.018em', h1: 2.5, h2: 1.444, h3: 1.111,
      bodyFeat: 'normal', headFeat: 'normal', monoFeat: 'normal', label: 'mono',
      current: true
    },
    {
      id: 'inter-tuned', n: 2, kind: 'Sans · tuned', name: 'Inter, tuned',
      tagline: 'Same files, better settings.',
      why: 'Turns on Inter’s own OpenType options: tailed l and serifed I (no I/l/1 mix-ups), curly punctuation, display optical size on headings, lighter weight on dark.',
      best: 'Biggest gain for no new download.',
      watch: 'Subtle; the look stays familiar.',
      gf: ['Inter:opsz,wght@14..32,300..800', 'JetBrains+Mono:wght@400..700'],
      ui: INTER, body: INTER, head: INTER, mono: JB,
      px: 18, lh: 1.68, bodyW: 400, bodyWDark: 370, headW: 620, h3W: 600,
      track: '-0.024em', h1: 2.6, h2: 1.5, h3: 1.133,
      bodyFeat: '"cv05" 1, "cv08" 1, "ss03" 1', headFeat: '"cv05" 1, "cv08" 1, "ss03" 1',
      monoFeat: LIGS_OFF, label: 'mono'
    },
    {
      id: 'geist', n: 3, kind: 'Sans', name: 'Geist + Geist Mono',
      tagline: 'Crisp, product-grade, Swiss.',
      why: 'Vercel’s superfamily: tighter apertures, rational shapes; the mono is the same skeleton so code sits in the sentence naturally.',
      best: 'Feels like a premium dev tool.',
      watch: 'Popular in 2025-26 product sites; less distinctive than it was.',
      gf: ['Geist:wght@300..800', 'Geist+Mono:wght@400..700'],
      ui: '"Geist"' + SANS, body: '"Geist"' + SANS, head: '"Geist"' + SANS, mono: '"Geist Mono"' + MONO,
      px: 18, lh: 1.68, bodyW: 400, bodyWDark: 380, headW: 600, h3W: 580,
      track: '-0.03em', h1: 2.6, h2: 1.5, h3: 1.133,
      bodyFeat: 'normal', headFeat: 'normal', monoFeat: 'normal', label: 'mono'
    },
    {
      id: 'plex', n: 4, kind: 'Sans', name: 'IBM Plex Sans + Plex Mono',
      tagline: 'Engineering manual.',
      why: 'Grotesque with humanist details and real character; Plex Mono is one of the most readable code faces for long blocks.',
      best: 'Strong, technical voice; superb mono.',
      watch: 'Smaller x-height, so it is set slightly larger.',
      gf: ['IBM+Plex+Sans:wght@400;500;600;700', 'IBM+Plex+Mono:wght@400;500;600'],
      ui: '"IBM Plex Sans"' + SANS, body: '"IBM Plex Sans"' + SANS, head: '"IBM Plex Sans"' + SANS, mono: '"IBM Plex Mono"' + MONO,
      px: 18.5, lh: 1.65, bodyW: 400, bodyWDark: 400, headW: 600, h3W: 600,
      track: '-0.012em', h1: 2.45, h2: 1.43, h3: 1.11,
      bodyFeat: 'normal', headFeat: 'normal', monoFeat: 'normal', label: 'mono'
    },
    {
      id: 'editorial', n: 5, kind: 'Serif', name: 'Newsreader + Source Serif 4',
      tagline: 'Long-form book page.',
      why: 'Serif body for sustained reading, a display serif for headings with optical sizes; UI stays Inter so the app chrome is unchanged.',
      best: 'Most "deep reading" of the set; reads like a textbook.',
      watch: 'Serifs thin out on dark at small sizes; needs the dark weight boost.',
      gf: ['Newsreader:opsz,wght@6..72,400..700', 'Source+Serif+4:opsz,wght@8..60,400..700', 'Inter:opsz,wght@14..32,300..800', 'JetBrains+Mono:wght@400..700'],
      ui: INTER, body: '"Source Serif 4"' + SERIF, head: '"Newsreader"' + SERIF, mono: JB,
      px: 19, lh: 1.62, bodyW: 400, bodyWDark: 420, headW: 560, h3W: 560,
      track: '-0.012em', h1: 2.8, h2: 1.6, h3: 1.2,
      bodyFeat: 'normal', headFeat: 'normal', monoFeat: LIGS_OFF, label: 'mono'
    },
    {
      id: 'literata', n: 6, kind: 'Serif · e-reader', name: 'Literata + Inter',
      tagline: 'Built for screens and e-readers.',
      why: 'Literata was drawn for Google Play Books: low contrast, sturdy serifs, optical sizes. Headings and UI stay sans so scanning stays fast.',
      best: 'Serif comfort that holds up in dark mode.',
      watch: 'Two voices (serif body, sans heads); code in Fira Code.',
      gf: ['Literata:opsz,wght@7..72,400..700', 'Inter:opsz,wght@14..32,300..800', 'Fira+Code:wght@400..600'],
      ui: INTER, body: '"Literata"' + SERIF, head: INTER, mono: '"Fira Code"' + MONO,
      px: 18, lh: 1.66, bodyW: 400, bodyWDark: 400, headW: 650, h3W: 620,
      track: '-0.02em', h1: 2.5, h2: 1.444, h3: 1.111,
      bodyFeat: 'normal', headFeat: 'normal', monoFeat: LIGS_OFF, label: 'mono'
    },
    {
      id: 'atkinson', n: 7, kind: 'Accessible', name: 'Atkinson Hyperlegible Next',
      tagline: 'Every letter unmistakable.',
      why: 'From the Braille Institute: exaggerated differences between I l 1 | and 0 O o, wide apertures. The 2025 "Next" cut adds weights, and there is a matching Mono.',
      best: 'Low-vision and dyslexic readers; tired late-night revision.',
      watch: 'Quirky shapes; less "premium" at display sizes.',
      gf: ['Atkinson+Hyperlegible+Next:wght@300..800', 'Atkinson+Hyperlegible+Mono:wght@400..700'],
      ui: '"Atkinson Hyperlegible Next"' + SANS, body: '"Atkinson Hyperlegible Next"' + SANS, head: '"Atkinson Hyperlegible Next"' + SANS, mono: '"Atkinson Hyperlegible Mono"' + MONO,
      px: 18.5, lh: 1.65, bodyW: 400, bodyWDark: 400, headW: 700, h3W: 650,
      track: '-0.01em', h1: 2.45, h2: 1.43, h3: 1.11,
      bodyFeat: 'normal', headFeat: 'normal', monoFeat: 'normal', label: 'mono'
    },
    {
      id: 'lexend', n: 8, kind: 'Accessible', name: 'Lexend + Fira Code',
      tagline: 'Wide, open, unhurried.',
      why: 'Drawn around reading-fluency research: generous letter spacing and wide forms to reduce crowding.',
      best: 'Readers who find dense text tiring.',
      watch: 'Evidence for its fluency claims is mixed; wide letters mean fewer words per line.',
      gf: ['Lexend:wght@300..700', 'Fira+Code:wght@400..600'],
      ui: '"Lexend"' + SANS, body: '"Lexend"' + SANS, head: '"Lexend"' + SANS, mono: '"Fira Code"' + MONO,
      px: 17, lh: 1.72, bodyW: 350, bodyWDark: 320, headW: 600, h3W: 550,
      track: '-0.02em', h1: 2.5, h2: 1.47, h3: 1.12,
      bodyFeat: 'normal', headFeat: 'normal', monoFeat: LIGS_OFF, label: 'mono'
    },
    {
      id: 'grotesk', n: 9, kind: 'Display', name: 'Space Grotesk + Inter + Space Mono',
      tagline: 'Techy headings, calm body.',
      why: 'Space Grotesk headings give the brand a voice; Inter keeps the body neutral; Space Mono for code and labels.',
      best: 'Distinctive section headings without hurting the body.',
      watch: 'Space Mono is wide and quirky in long code blocks.',
      gf: ['Space+Grotesk:wght@400..700', 'Inter:opsz,wght@14..32,300..800', 'Space+Mono:wght@400;700'],
      ui: INTER, body: INTER, head: '"Space Grotesk"' + SANS, mono: '"Space Mono"' + MONO,
      px: 18, lh: 1.7, bodyW: 400, bodyWDark: 380, headW: 600, h3W: 600,
      track: '-0.02em', h1: 2.65, h2: 1.5, h3: 1.15,
      bodyFeat: '"cv05" 1, "cv08" 1', headFeat: 'normal', monoFeat: 'normal', label: 'mono'
    },
    {
      id: 'fraunces', n: 10, kind: 'Display', name: 'Fraunces + Instrument Sans',
      tagline: 'Warm editorial-modern.',
      why: 'A soft "old-style" display serif for headings (SOFT axis on) over a clean modern sans body. Gives the site a recognisable, human personality.',
      best: 'The most branded look; titles feel crafted.',
      watch: 'Personality can feel off-key next to the orange console UI.',
      gf: ['Fraunces:opsz,wght,SOFT@9..144,400..700,0..100', 'Instrument+Sans:wght@400..700', 'JetBrains+Mono:wght@400..700'],
      ui: '"Instrument Sans"' + SANS, body: '"Instrument Sans"' + SANS, head: '"Fraunces"' + SERIF, mono: JB,
      px: 18, lh: 1.66, bodyW: 400, bodyWDark: 400, headW: 600, h3W: 580,
      track: '-0.01em', h1: 2.85, h2: 1.6, h3: 1.2,
      bodyFeat: 'normal', headFeat: 'normal', headVar: '"SOFT" 60', monoFeat: LIGS_OFF, label: 'mono'
    },
    {
      id: 'terminal', n: 11, kind: 'Mono-forward', name: 'JetBrains Mono heads + Inter',
      tagline: 'Lean all the way into "Command".',
      why: 'Headings, labels, numbers and nav in JetBrains Mono; only running prose stays in Inter. Matches the console look of the app chrome.',
      best: 'Strongest match to the Command design direction.',
      watch: 'Mono headings are wide; long headings wrap more.',
      gf: ['JetBrains+Mono:wght@400..800', 'Inter:opsz,wght@14..32,300..800'],
      ui: JB, body: INTER, head: JB, mono: JB,
      px: 18, lh: 1.7, bodyW: 400, bodyWDark: 380, headW: 700, h3W: 650,
      track: '-0.035em', h1: 2.2, h2: 1.33, h3: 1.06,
      bodyFeat: '"cv05" 1, "cv08" 1', headFeat: 'normal', monoFeat: LIGS_OFF, label: 'mono'
    },
    {
      id: 'redhat', n: 12, kind: 'Superfamily', name: 'Red Hat Display / Text / Mono',
      tagline: 'One family, sized for each job.',
      why: 'Separate Text and Display cuts (spacing and shapes tuned for each size) plus a matching mono. Friendly geometric warmth, very cohesive.',
      best: 'A complete system from one designer; cohesive at every size.',
      watch: 'Slightly rounder, friendlier tone than today.',
      gf: ['Red+Hat+Display:wght@300..900', 'Red+Hat+Text:wght@300..700', 'Red+Hat+Mono:wght@300..700'],
      ui: '"Red Hat Text"' + SANS, body: '"Red Hat Text"' + SANS, head: '"Red Hat Display"' + SANS, mono: '"Red Hat Mono"' + MONO,
      px: 18.5, lh: 1.65, bodyW: 400, bodyWDark: 380, headW: 700, h3W: 650,
      track: '-0.015em', h1: 2.6, h2: 1.5, h3: 1.15,
      bodyFeat: 'normal', headFeat: 'normal', monoFeat: 'normal', label: 'mono'
    }
  ];

  /* Font-independent refinements. Applied together when the specimen's
     "Refinements" switch is on (default for every alt except #1 current). */
  window.TYPE_REFINEMENTS = [
    { id: 'measure', name: 'Per-font line length', desc: 'Width is recalibrated for each face so every option holds the ~77 characters per line chosen in the redesign (today it is a fixed 66ch, which drifts with each font’s letter width).' },
    { id: 'dark-weight', name: 'Dark-mode weight compensation', desc: 'Light-on-dark text blooms and looks bolder. Variable fonts drop ~20-30 weight units in dark so both themes read the same.' },
    { id: 'numerals', name: 'Tabular, slashed-zero numbers', desc: 'Stats, tables, badges and code use fixed-width digits and a slashed 0, so 80,000 / 1,000 line up and 0 vs O never confuse.' },
    { id: 'ligatures', name: 'Literal code (no ligatures)', desc: '-> == != && show as typed, not as merged arrows. Learners copy what they see; a reader setting can turn them back on.' },
    { id: 'lede', name: 'Lede paragraph', desc: 'The first paragraph of a topic is set one step larger in full-contrast text: a clear "start here".' },
    { id: 'hyphens', name: 'Hyphenation on phones', desc: 'hyphens:auto under 480px only, so narrow columns do not leave rivers or ragged gaps.' },
    { id: 'synthesis', name: 'No faux bold / italic', desc: 'font-synthesis:none: if a weight or italic is missing, the browser never smears a fake one.' },
    { id: 'balance', name: 'Balanced headings, pretty paragraphs', desc: 'text-wrap: balance on headings, pretty on paragraphs (no one-word last lines). Already on today; kept.' }
  ];

  window.gfHref = function (alt) {
    return 'https://fonts.googleapis.com/css2?' + alt.gf.map(function (f) { return 'family=' + f; }).join('&') + '&display=swap';
  };
})();
