# Harbour visual finish

This record describes the earlier finish. The [cinematic lighting pass](HARBOUR-CINEMA.md) is now the Harbour development default. Add `&harbourCinema=0` for the settings documented below.

This pass lives in the development sources. The selected Iron Covenant package, launch commands, historical builds and saves remain separate.

[Earlier daytime finish](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance&harbourCinema=0) requires the existing development server. For a visual comparison on a fresh load, append `&harbourPolish=0`. This switch does not write a save or change the selected release. Shared implementation changes such as recycling particle records remain in place. The pre-edit source checkpoint is the exact reference for the earlier implementation.

## What changes in the frame

* The day and morning sun and environment turn together relative to the spawn avenue. The existing lighting presets still determine elevation. The surface response now accounts for viewing direction, distance, sea level and time of day. Shop lights use existing slots. Grading and contact shading live in the existing cinematic pass.
* Roads use the existing wear field to separate tire paths, rough aggregate, damp gutter edges and worn paint. Repeated seam and fastener decoration is reduced on broad surfaces. Near-field stone, metal, glazing and cloth vary in roughness. Room shading uses the actual pane and view direction. The interior geometry and traversable entrances stay in place.
* The shared parcel code adds details to eligible door surrounds, soffits and roof edges. The Exchange opposite spawn, retained façades, shelters and the High Line have local additions. The street kit varies displays at 12 market counters and adds hardware to service kiosks, planters and pedestrian signals. Small pieces use their existing parent member and detail range. No new street obstacles or independent damage targets were added.
* Wind bends foliage from its attachment. The waterfront uses shore and pier breaks and distance-dependent chop. High can switch the water surface to a displaced mesh. The ferry, rail and road routes remain as authored.
* Armour and cloth retain their original maps. The material hook uses the UVs to vary close detail and the resolved speed to adjust the cloth response. Paired boot shadows sample beneath the posed feet. In fast flight a short-lived pair of traces follows the outside cape strands when the rig, quality and motion settings support it. There are no edits to the model, player animation or casting code.
* Moving traffic gets lacquer, lower-body dirt and tinted windows. The existing rolling sounds follow the surface wetness and radial velocity of each vehicle. Banking shifts the existing wind voice. Neither change adds a continuous sound source.
* Metal and glass impacts use different streaks, lifetimes and light colors. The short contact light yields to active power and actor lighting. Pooled residue, wind-shaped smoke and the burning-source effects use the existing damage events. These are presentation changes. Power selection, damage, destruction rules and collision geometry remain the game's responsibility.

## Cost controls

| Setting | Rendering choices |
| --- | --- |
| Low | Direct rendering, existing single contact shadow, flat water geometry and no cape wake |
| Medium | Compact cinematic path, two boots in one instanced draw where available, shader water and simplified automotive finish |
| High | Additional reflection and scatter work where enabled, geometric swells, vehicle clearcoat and a single shared draw for both cape traces during fast flight |

Reduced or disabled camera motion suppresses the cape traces. The finer street details use the kit's existing distance bands. Cloud and spark records are recycled. The changes add no full-screen pass, dedicated spark light, imported model, external audio or network service.

## Scope and handoff

The 100-upgrade guide informed the selection. This pass focuses on the active Harbour renderer, shared kits and the locations listed here. It does not establish that every building or surface is free of overlaps. The virtual room details are visual, and small fittings break with the host structure.

No build, preview, shader compilation, gameplay test, screen comparison or frame-time measurement was run for this pass. The first future review should cover the spawn in day and night, street-to-roof transitions, the market and waterfront at speed, damaged supports, all power effects under load and frame times on the target GPU.

The source snapshots are in [the pre-edit folder](../../archive/iron-harbour-before-finish-20261229T1610) and [the post-edit folder](../../archive/iron-harbour-finish-20261229T1631). They are development checkpoints. Neither is a packaged release.

