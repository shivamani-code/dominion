# DOMINION reactive district — source physics pass

Opt-in: `?map=town10&quality=medium&physics=cpu&feel=1&sandbox=1&world=1`. Prior V6, feel-only, and sandbox modes remain intact. The physics pass uses real Rapier CPU rigid bodies and exact source geometry where specified; it is a bounded fictional game system, not a real-world structural model. No Unreal, new city asset, or physical GPU solver claim.

## Genuine mutable authored street

Source glTF V6 node 197 `Town10HD_Road_Road_21Node_(0,_0)`, original material MI_Road_01, and marking primitives nodes 143/144. Original road polygons contain paint holes: the source asphalt covers 104.474932 m² and the complementary yellow/white marking geometry covers 3.525068 m² within x[-3,9], z[-17.1,-8.1]. Total original area 108 m². Copying a generic terrain plane would lose this authentic topology.

- Original road and paint triangles clipped into exact rectangular perimeter plus a 0.35m grid interior; interpolated source normal/UV retained. Original perimeter remains rendered and queryable. No overlapping flat original floor below the interior.
- Interior source render and both actual Rapier worlds use the same 4,645 triangles; original marking strips deform with asphalt. Player and debris collision refresh when the mutable revision changes. Outside patch, existing solver ground proxies remain unchanged.
- Amplified game-adaptation Rift may deform only an actual target within the small patch; bounded smooth depth profile <=1.35m, zero displacement on patch edge, max eight strokes per reset. No fake decal as sole effect, no water/fluid simulation and no detached terrain fragments.
- Scoped repair refuses with explicit message if player or physical rubble intersects returning street region. Safe repair restores original surface and collision exactly. Full reset restores geometry and all source objects.
- World-only spawn [2.5,0.03,-8.5], heading 0, verified actual support. Patch center [3,0,-12.6].

## Authored assembly expansion

380 genuine source body candidates: 88 selected whole props and 292 structural candidates. Nine support-linked assemblies contain 208 source parts and 364 support relationships, including the original three timber pergolas, three bus shelters, and a 24m parking facade entrance bay. World-only fourth authored shelter node2788 uses identical source position/normal/UV/index arrays to node2797 (verified bitwise) with its actual distinct MI_BusStop_v2 source material and exact original transform. Original west parking facade entrance node2039 slot1 plus six stacked original node2035 slots38,29,22,16,9,45 use identical source mesh/triangle partition and authentic rotated placement. Both are real local facade bays, not full parking building collapse.

Live body budget 88, direct burst cap36; intact exact removable source collider count325. Current actual nav total443,138 triangles (<480,000). First seven assemblies, stable source positioning, original slot visibility, initial supported state, secondary gravity release and collision-based impacts retained. Exact body/source identity and collider removals restore on reset.

## Character-appropriate actual fields

- Optional new API `applyWorldField(center,direction,mode,radius,strength,dt)` for bind, repel, stasis and directional wave, restricted to world=1. Real solver velocity/occlusion body state; bounded forces and release budgets, no movement tween.
- Bind gathers/raises/damps same previously released physical bodies around an elevated anchor and accrues actual localized source support stress. Repel alters their actual motion.
- Stasis pauses affected live dynamic rigid bodies, saving linear and angular velocities and resuming them on release/expiry. Not rewind. Cancel/resume/reset clear stasis; sleeping bodies need no freeze.
- Wave is a directed localized forward force on intersecting objects and real support strain; combat drives the ground-reaching sweep. Not generic elemental spells. Visual effects must respond to real field/collision outcomes.
- `deformGround(point,radius,depth)` returns actual changed vertex count and current depth; no change outside eligible surface. Stats expose ground revision, render-source height, exact source counts, field applications, actual field IDs, release counts and stasis bodies.

## Verified (CPU, geometry-only actual-source load)

`node --experimental-strip-types tests/town10-world-physics-cpu.mjs` — **18/18 PASS**. Exact report `docs/qa-town10-world/physics-source-cpu.json`. Peak RSS 667 MB, minimum available RAM 3910 MB. Texture references stripped only in test memory; actual V6 geometry/index/transform unchanged.

- 1,274 deformed source vertices; deepest relief approximately 1.244m. Eight samples match the actual rendered-source triangle ray and player Rapier collision height within 0.012m. Boundaries unchanged, outside deformation rejected.
- Player capsule traverses x=-3.8,z=-12.5 through depth y=-1.20 to x=8.504,z=-12.581,y=.022. Actual jump from y=-1.212 to .454, lands -1.217. Occupied terrain repair fails explicitly; safe local terrain repair succeeds exactly.
- Separate solver-only fixture: unchanged genuine source trashcan geometry cloned and placed above authentic crater in test, not a new game asset/placement. After actual release, physical body center settles y=-.915 on matching source ground y=-1.159 with measured contact.
- Same actual live authored prop: bind lift >2m; repel moves ~1.75m; stasis holds fixed positions, resume moves ~2.96m, directional wave pushes +X. Restore exact.
- Fourth source shelter: one immediately released post, six gravity/support-loss secondary releases, max drop 2.689m, 37 actual measured contacts. West parking bay: one direct jamb, 25 secondary releases, max drop22.826m, 397 real contacts. Original slots and exact query collider health restored globally. Full reset restores all source-body centers and mutable terrain.
- Actual rendered visual/native input QA remains separate. These CPU tests do not claim a rendered game-quality milestone, full-city destruction, stress-measured engineering simulation, solver-native welds, or GPU terrain physics.
