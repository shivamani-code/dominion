# DOMINION — sandbox powers (opt-in)

Play the existing city using `?map=town10&quality=medium&feel=1&sandbox=1`. Sandbox starts with the imported opponent dormant: no AI pursuit, attack, accidental actor hit or camera obstruction. Press X to enable/disable an optional local duel without changing the district. The original feel-mode and duel URLs retain their input/gameplay behavior.

## Controls

Select slots with 1–5 or the ability strip, aim with the existing camera, then use LMB. A second pointer-down cannot start another held cast. Esc/menu/focus loss cancels pending input and unexecuted field pulses; it never pretends prior physical motion did not happen.

| Slot | Power | Physical behavior | Full hold |
|---|---|---|---:|
| 1 | Bolt | Aimed projectile; tap 6.8 game impulse / 3.4 m, charged 34 / 5.4 m; exact source or loose-body intersection | 1.05 s |
| 2 (default) | Rupture | Reticle-centered radial blast, 11–27 fictional impulse / 4.1–8.2 m radius | 0.85 s |
| 3 | Grasp | Stable acquired reticle center elevated 1.2 m; 12 Hz pull field 15–26 m/s² over 7.5 m; on release three finite 30 m/s² repel ticks if real bodies responded | 4 s |
| 4 | Ward | Actual shield starts on press; maintain while held, with 1.4–2.05 s shield tail on release; blocks damage in optional duel | 3 s |
| 5 | Raze | Stronger directional support-local strike, 20–52 fictional impulse / 3.1–5.2 m radius. Requires confirmed world/loose/actor hit; an empty ray spends nothing | 1.35 s |

**Shift+T:** local restore, 11 m zone around confirmed reticle hit. The solver restores actual source geometry, hierarchy and rigid transforms; whole connected assemblies are restored atomically, obstructed groups are rejected. This is reconstruction/reset, not a time-rewind simulation. **T:** restore entire sandbox and reset powers/counters/opponent. Grasp can act on anchored eligible source props and actual released physical bodies, not decorative duplicate meshes.

Sandbox energy regenerates at 20 units/s except during sustained Grasp/Ward. Bolt spends 4–19; Rupture 9–18; Grasp starts at 4 and drains 10/s during physical pull; Ward starts at 8 and drains 5/s; Raze 20–34. Ability strength is limited by available energy. Empty cast indicators are not physical destruction. Opaque scene collision queries and actual source/debris body queries decide hit targets, and the confirmed release/collision callback creates dust/impact feedback.

## Reference distinction

The interaction pattern is inspired by developer descriptions of [Small Magic's destructible systems](https://patch.gg/blog/threejs-destructible-buildings): active local physical groups, support damage and scene restoration. The original upstream README endpoint did not resolve, but the [v2.2.1 MIT mirror README](https://github.com/alan313313/small-magic/blob/main/README.md), [spell dispatcher](https://github.com/alan313313/small-magic/blob/main/src/spells.js) and [licence notes](https://github.com/alan313313/small-magic/blob/main/LICENCE-NOTES.md) were reviewed selectively. They distinguish held-and-released projectiles, continuous held effects, a sustained localized physical attraction, and true time rewind, with sandbox separated from duels. The mirror identifies itself as the final MIT release, before upstream changed license; protected character/sound recordings are omitted. The [three-avbd official project](https://github.com/sbobyn/three-avbd) advocates meter-scale collision bodies and verifying replayed actions. No Small Magic assets, spell code, exact spell names or protected audio were copied. This is not a claim of equivalent 5,000 load-armed welds, elemental ground deformation, true time rewind, or complete city-wide destruction.

## QA

`node --test tests/combat.test.mjs tests/charge-power.test.mjs tests/sandbox-powers.test.mjs`

29/29 tests passed at implementation, including nine sandbox-specific tests. The real Rapier fixture confirmed Grasp moved the same source-body ID closer to its elevated center, applied a real repel to that body (same ID, actual displacement, confirmed `fieldLastMode`), then local restoration returned its world matrix exactly and a radial strike detached it again. Dormant opponent, shield damage absorption, held input stability, empty-field/missed targeted cast behavior, source restoration, and baseline battle flow passed. `npm run typecheck` passed. Actual Town10 runtime browser interaction, renderer and physics backend performance are separate QA evidence.

Debug state reports confirmed actual counts: `fieldAffected` counts body-force applications (not unique bodies), solver `fieldUniqueBodies` counts distinct body IDs; `released` is cumulative spell-driven releases while solver `destroyed` is current detached pieces; `restored` is cumulative successful local restoration, `lastRestored` most recent returned count. Actor/scene feedback is separate from solver body events.

