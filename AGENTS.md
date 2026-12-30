# DOMINION project preview

When asked to preview, run, or show the game for play, use the current, selected packaged Iron Covenant release, not a legacy prototype.

- URL: http://127.0.0.1:5210/?patrol=1 (do not omit ?patrol=1).
- Verify HTTP 200 and X-Dominion-Release: Patrol-20261227T043858673Z-48d09ce16486.
- If not running, use npm run preview (or Play-Iron-Covenant.cmd). The static package is selected deliberately and does not require a rebuild.
- Port 5197 (npm run dev) is developer-only legacy/default mode; 5198 (npm run preview:legacy) serves older dist. They are not the current play preview. Port 5211 was a separate slower traffic experiment; do not promote it merely because it is newer.
- Current release report: docs/qa-town10-world/iron-focus-lane-check-control/RELEASE.md.
- Preserve all historical builds and assets. Do not unnecessarily rebuild or overwrite dist to preview.
