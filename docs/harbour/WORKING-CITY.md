# Iron Harbour working city

This is the editable Iron Covenant city branch in the project source. The selected packaged release and the original public assets are unchanged. The launcher for the selected release still points to the package identified in the root README. This working revision has not been packaged or playtested.

## Places and routes

| Place | Approximate world X, Z in metres | Traversal and destruction |
| --- | --- | --- |
| Hikari Exchange | −6, 20 | Turquoise double arrows lead into a full-height flight atrium. Street glazing breaks independently. |
| Meridian | 15, −134 | A continuous opening passes through both tower setbacks to the roof. |
| Berth 09 | −144 to −54, −162 | Open freight boxes give cover. The outer rails carry two hoists with separate cables, spreaders and loads. |
| North Pier | 26, −167 | Wide stairs and a clear centre aisle join the waterfront. The deck, columns, spans, signs and lamps have distinct supports. |
| Tidal crossing | 102, −139 | The high crossing spans two towers at roughly 74 m. Both ends anchor to floor slabs. |
| Waterfront Central | −10, 108 | Two raised platforms overlook the underpass. The stopped train is part of the bridge load. |
| Gallery | 131, −4 | The hall connects the north and south wings. The hanging sculpture has breakable supports. |

The cargo yard, layered harbour skyline, island promenade and elevated railway draw on Hong Kong and Japanese port neighbourhoods. They form a fictional city. The far shore, ships and distant bridges are background scenery. Permanent quay foundations sit below the destructible buildings. Road deformation uses the existing authored surfaces.

## Source layout

- `src/harbour/index.ts` assembles the city. `plan.ts` owns parcel dimensions and flight access. Building shells, floors, interiors and roof details share the same world coordinates and support graph.
- `kit.ts` owns damageable geometry, glazing, collider proxies and illumination bindings. `atria.ts` builds physical strips around the open middle of a floor. `freight.ts` and `promenade.ts` build the northern waterfront.
- `src/imported-destruction.ts` owns the physical lifecycle. `settled.ts` combines eligible sleeping meshes for rendering and releases their original draws when disturbed. `fracture.ts` handles persistent central rubble and short-lived edge fragments.
- The optional canopy indices are in `src/harbour/canopy.bin`. They reuse source vertices and are generated offline by `scripts/harbour/canopy.mjs`.

The untouched starting source is in `archive/iron-harbour-before-20261227T1202`. Previous measurements and captures in the workspace predate the latest waterfront, glazing, flight paths and rooftop changes. They do not establish performance or correctness of this revision. Testing is deferred to a single final pass.
