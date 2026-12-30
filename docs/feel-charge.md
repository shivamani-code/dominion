# DOMINION feel-mode: aimed charge/release

## Scope

The existing bolt is extended only on the opt-in `?feel=1` play path. Hold LMB, aim, then release. No automatic repeat, no expenditure or projectile before release. A tap retains the established bolt's cost, cooldown, damage and blast. Cancel on menu, Escape, pointer cancellation or focus loss without spending anything. T resets the encounter and all charge counters.

Full hold is reached after 1.05 **simulation** seconds. Charge continues while moving or looking and caps until release. Charge visual and HUD are indicators of the same fixed-step state; not alternate gameplay systems.

| Game quantity | Short tap (<0.16 s) | Full charge |
|---|---:|---:|
| Energy | 4 | 19 |
| Cooldown | 0.32 s | 1.03 s |
| Enemy damage | 10 | 28 |
| Local blast radius | 3.4 m | 5.4 m |
| Fictional blast strength | 6.8 | 34 |

The existing pulse remains broader; the new option is deliberately directional and local. Available energy limits effective strength. There is one projectile, and the actual source destruction adapter receives the resulting collision coordinate. Direction is passed to the destruction solver for a charged hit; hit counts, new released pieces and re-impulse counts are separate. A loose physical object may be aimed at through the optional solver's current debris collision query. Exact city raycast is used on the new path through the player's navigation query when available. The legacy mode retains its prior input and collision path.

The original player rig's optional charge hook holds the existing authored Cast anticipation pose, advances to its release landmark on pointer-up and plays recovery. The compact charge indicator follows the actual hand query when available. It is hidden on tap/release/cancel/reset. No model/skin or motion data is overwritten by combat code.

## Technical reference and difference

- [Small Magic developer article](https://patch.gg/blog/threejs-destructible-buildings): its local destruction comes from constructed rigid pieces, load-conditioned welds, impulses, and real break events; untouched structures remain quiet. It explicitly identifies the game's source license as Patch, while its physics block is MIT. The linked game source/README did not resolve in the web lookup (raw README returned 404). No game code, artwork or audio was copied.
- [three-avbd official README](https://github.com/sbobyn/three-avbd): meter-scale real bodies, measured physics and replayable checks. The current project already uses three-avbd 0.3.0 or Rapier; the article's newer vendored load-bearing solver is not implicitly installed. This combat feature does not claim that a whole city has authored structural welds or that its fallback is equivalent to Small Magic's solver.

## Verification

`node --test tests/charge-power.test.mjs tests/combat.test.mjs`

20/20 passed during implementation, including 8 new tests: monotonic resource-limited charge profile; ordinary-mode behavior; full held cast and release-time aim; tap/cancel/competing ability; exact/loose hit query; no hit in unoccupied space; reset; actual Rapier-backed source object release, movement, a second aimed impulse against the settled body's current OBB, and restoration. In the last test, `destroyed` remained one while `reimpulsed` incremented to one and true body displacement exceeded 0.05 m. Integrated Town10 browser input, authored target hits and both rendering/physics backend status must be confirmed separately by gameplay QA.

