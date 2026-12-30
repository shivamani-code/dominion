# Iron Dominion: field interface and effects

## Controls
Desktop-first. Right-drag the viewport to look, or double-click to lock free mouse-look; Esc releases it. WASD moves, Shift sprints, Space jumps/ascends, F toggles flight and C descends. LMB casts bolt, Q shields, E releases a pulse, R casts ultimate, T resets. H opens the compact field manual; it also contains quality and restart. Opening releases pointer lock. This version does not claim phone gameplay or provide a touch stick.

## Interface
The corner objective and enemy meter keep the view clear; HP, energy, flight and four key/cooldown indicators sit below. Details (active backend, FPS, imported/proxy character, fragments released) are in the manual, not constantly over the character. CSS uses system fonts and original inline insignia, reduced-motion overrides, responsive geometry and no external assets. Accessibility includes labelled meters, a native modal and keyboard-operated menu buttons. The modules use the interfaces in src/ui.ts and src/fx.ts. Asset loaded must be a verified model flag, not a scene-ready flag. Health/energy are percentages, cooldowns seconds in bolt/shield/pulse/ultimate order. The overlay emits doom:menu with detail.open so input code can suspend gameplay.

## Effects
Six named events (bolt, hit, enemyHit, shield, pulse, ultimate) use three reusable instanced meshes: flecks, rings and a ward. Hard caps are 176, 20 and 3 instances respectively (56, 8 and 3 for reduced motion). The visual vocabulary uses green/warm silver marks for the player and contrasting enemy impacts. No audio or music, no hidden damage calculations, no simulated mesh destruction, no camera shake, no custom renderer, and no post-processing requirement. Actual impulses and structure breakup are provided by the physics/gameplay modules.

## Checks run
- Strict, standalone TypeScript checks for ui.ts and fx.ts with DOM and Vite types passed.
- Node/Three FX lifecycle stress: 5,000 event emissions; maxima 176/20/3, finite transforms, all expired after 90 frames; reset and disposal restored empty state. This is a lifecycle test, not a GPU benchmark.
- Headless Chrome/Playwright on an isolated HUD harness: gauges, fallback/loaded label, H manual, quality/restart callbacks, victory, disposal and responsive geometry checked without page errors. Measured combined objective, button and console rectangles covered about 5.8% at 1280x720, 8.7% at 390x844, 13.1% at 844x390, 15.8% at 320x568 (before final control-copy revision; reticle and transient hints excluded).
- No frame-rate guarantee is implied by isolated UI/FX tests; validate gameplay and backend separately on the RTX 3050.
