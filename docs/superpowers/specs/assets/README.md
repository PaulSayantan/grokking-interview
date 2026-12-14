# Redesign mock assets

- `2026-12-15-mock-c-command.html` — the chosen Direction C mock (self-contained; open it via any static server from this folder, e.g. `npx serve .`, so the sibling script loads).
- `2026-12-15-mock-shared-content.js` — the real-content payload the mock renders (generated, do not edit).
- `2026-12-15-mock-build-content.mjs` — regenerates the payload: `node 2026-12-15-mock-build-content.mjs <repoRoot> <outDir>`.
