# Harbour close-up detail

Development source for the existing Harbour map on 5220. Harbour Cinema, camera, time of day, weather, shadow settings, grading and exposure keep their existing controls. The close-up layer follows Cinema and defaults on in Medium. It does not write preferences or save data.

- [Current cinematic day with detail](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance)
- [Same cinematic day without this detail pass](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance&harbourClose=0)
- [Current cinematic night with detail](http://127.0.0.1:5220/?patrol=1&harbour=1&time=night&motion=performance)

The links assume the existing development server is running. Use a fresh navigation when changing the flag. `harbourCinema=0` still requests the older lighting and finish. The packaged selection on 5210 remains separate.

## Source checkpoints

- Before this pass, `archive/iron-harbour-before-detail-20261229T1725`
- With this pass, `archive/iron-harbour-detail-20261229T1740`

These are separate copies of the working source with project configuration and selected notes. The second includes the packed material and its authoring script. Public assets, historical releases, installed packages and saves stay in place. To compare source, open corresponding files in the two snapshots. Use the query switch for a reversible visual comparison.

## Building register

The 34 address profiles in `src/harbour/fittings.ts` specify the entry kit, depth in millimetres and interval between service bays. The lot's existing design controls trim and signs. Geometry is added inside existing member callbacks. Narrow openings, floor number, flank, clear glazing and available piers determine which parts fit. No additional gameplay doors or blockers were placed.

| Entry family | Lot IDs | Street treatment |
| --- | --- | --- |
| Access control | 201, 223, 224, 243, 245 | Dark reader casing, scan strip and edge pull |
| Collection | 202, 220, 241, 246 | Deposit slot, return tray and hood |
| Gallery | 210, 217, 225, 230, 231 | Long pulls, fluted lower grille |
| Hospitality | 211, 212, 233, 242 | Slim reveals, elongated handles and hood |
| Clinical | 213, 229, 232 | Porcelain housing and reader |
| Maritime | 214, 216, 227, 228 | Protected pier louvres and side cheeks |
| Works | 215, 221, 234, 244, 247 | Short pulls and industrial louvres |
| Ticketing | 222, 226, 240, 248 | Slot, shelf and access surround |

The families share components. Each address has its own dimensions and repetition settings. Additional coverage includes the following areas.

- The street and service elevations use recessed seals, sills, shaded vents and pulls. The existing inclined structural bays receive matching rebates. Fans, service pipework and panel leads use their original roof equipment as supports.
- Retained curtain runs include actors 25, 43, 44, 53 and 65. The Exchange, Oriel, gallery piers, both bus shelters, podium windows, display cases, archive returns and garage screens have local fittings. Bridge seats, joints and guideway guards use the existing spans.
- Station and quay seating, seafront rails, avenue planters, gardens and waterfront plantings share the same close-distance bands. Roots and leaf litter belong to their planters. The road survey controls drain and cover locations. Joint shading stays on paving and curb edges.

## Materials and moving subjects

The original packed 1024-square linear texture covers 1.28 metres. Red and green carry slopes, blue carries surface variation and alpha stores water trails. The material scales directional brushing separately. Weather and local cover modulate runoff. Texture gradients, mip levels and range control fine detail. The offline authoring script is `scripts/harbour/harbour-micro.mjs` and creates a new file exclusively. The checked-in working asset is `src/harbour/micro-1280.bin`.

The two active traffic models share four instanced geometry batches for wheel faces, fixed calipers and front and rear optics. Medium uses a 33-metre range for these parts. The glass shader approximates a dashboard, seats and head restraints by view direction. Parked scenery and driveable interiors are outside this pass.

The hero finish derives a cloth mask from UV boundaries on the current outfit. Twill, seam relief and armour brushing use the supplied materials. Meshes, skinning, the animation mixer and full-body casts are unchanged. UV cuts can differ from real garment seams.

Confirmed glass fractures and energetic contacts can emit up to 32 visible pooled flakes on Medium. A known supporting floor allows one bounce. Structural metal impacts add sparks and a short fading plume, while concrete can release a second, lighter dust layer. Ground transfer marks use four atlas tiles and the existing short-lived instanced pool. Flat ground constraints prevent freely projected wall scars. The new particles are visual only.

## Scope and confidence

This is a source implementation record. No game run, compilation, preview, benchmark or visual inspection was performed for this pass. The register describes authored coverage. A per-building inspection, close-up alignment, shader and sampler compatibility, fragment behaviour, frame time and memory use remain unverified. Existing distant scenery continues to rely on the original lower detail levels.

