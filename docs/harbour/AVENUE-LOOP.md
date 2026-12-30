# Iron Harbour | Palace Road and the Exchange

The 28 December 2026 development checkpoint continues [Playable districts](PLAYABLE-DISTRICTS.md). Use [morning](http://127.0.0.1:5220/?patrol=1&harbour=1&time=morning) or [night](http://127.0.0.1:5220/?patrol=1&harbour=1&time=night) on the separate Vite server. Reload any already open development tab. The selected packaged release on port 5210 is unchanged.

## Coverage

| Location | What changed |
| --- | --- |
| Palace Road at Z 53 to 74 | Both elevations of 24 retained houses have individual window assemblies and roof caps. The retail side has paired display windows flanking the original entrances, projecting signs, soffits and awnings. Two sidewalk loops for six people use the existing pedestrian system when enabled. |
| South skyline | Kino, Iris, Rin and Tide stand on transfer floors over the existing houses. Two upper crossings connect the pairs. The western crossing and the Hikari crossing have ribbed roofs with sloped collision surfaces. |
| High line | A second elevated route connects two junctions on the existing guideway. It curves past Koyo, Vale, Palace Road, Mira and the museum. Bearing pairs tie spans to nearby buildings. This adds guideway geometry only. |
| Opposite spawn by the paired bus shelters at X 4 to 12 and Z −20 | Retained stone receives an anthracite finish. The Exchange has new recessed cases, framed upper glazing, gallery trim and a wrapped Oriel corner. The original shelters sit below a shared illuminated header and separate Vale and Mira indicators. The original stairs, strike opening and existing shops remain. |
| North and east | Three Exchange towers, the side and rear of the arcade and the parking structure have new exterior treatments. Louvres stop short of ramp connections. The backs and ends of the Vale and Mira blocks use the same window system. |
| Other districts | The existing canopy signs at 31 building entrances now have distinct raised lettering. Selective indirect shade extends farther below the elevated route. Existing landmark galleries and the station remain in place. |

The supplied spawn concept and video guided the layering, metal profiles, glass, daylight shade and illuminated interiors. This work keeps the original game layout. Most new cases are display windows. New interiors, additional moving trains and an overhaul of every outer parcel were outside this pass.

## Source and recovery

- `src/harbour/boulevard.ts`, `retained.ts`, `reclad.ts` and `circuit.ts` contain the new street, envelope, material and route work. `arcology.ts` contains the towers and roofs.
- The pedestrian route extension appends to existing city routes only when Harbour supplies them. No campaign, player power, save or packaged release changes.
- Before this pass, source was copied to `archive/iron-harbour-preloop-20261228T0456`. The new source snapshot is `archive/iron-harbour-loop-20261228T0513`. Both use the existing project assets.

## Offline review

TypeScript passed with no emitted files. In-memory assembly produced 17,255 Harbour sections, 217,972 collision triangles and 1,669,208 render triangles across the Harbour geometry. It found zero unmatched anchors, unsupported elevated sections, cyclic bearings, invalid part records or nonfinite geometry attributes.

No browser, gameplay test, visual capture or release build was run in this pass. The remaining review in the game should cover the exact view behind the two shelters, end-to-end traversal and destruction on the new links, storefront door clearances, pedestrians, the mission approach, both lighting conditions, shader compilation and frame time. Counts and connection checks alone cannot establish these results.

