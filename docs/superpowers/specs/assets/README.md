# Redesign mock assets

- `2026-12-15-mock-c-command.html` — the chosen Direction C mock (self-contained; open it via any static server from this folder, e.g. `npx serve .`, so the sibling script loads).
- `2026-12-15-mock-shared-content.js` — the real-content payload the mock renders (generated, do not edit).
- `2026-12-15-mock-build-content.mjs` — regenerates the payload: `node 2026-12-15-mock-build-content.mjs <repoRoot> <outDir>`.

Reader settings + typography v2 (spec: `../2026-12-15-reader-settings-typography-design.md`).
Serve this folder (`npx serve .`) and open:

- `2026-12-15-typography-gallery.html` — the 12 font packs as live previews + the refinements list.
- `2026-12-15-type-specimen.html` — one pack on the full article (`#alt=<id>&theme=&size=&refine=`).
- `2026-12-15-reader-settings.html` — the approved Aa Reader panel (saves to `gi-proto-reader` in localStorage).
- `2026-12-15-type-packs.js` — the 12 pack definitions (roles, tuning, Google Fonts preview specs).
- `2026-12-15-typography-content.js` — the shared payload above plus one real Java snippet.

These previews load fonts from Google Fonts; production self-hosts them.
