# Harbour cinematic lighting

## Compare the two looks

On the existing port 5220 development server, open either address on a fresh page. Both use the same Harbour map, daytime start and motion query.

| View | Usual quality preference | Fixed Medium comparison |
| --- | --- | --- |
| Cinematic, enabled by default | [Day](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance) | [Day on Medium](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance&quality=medium) |
| Previous finish | [Day](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance&harbourCinema=0) | [Day on Medium](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance&quality=medium&harbourCinema=0) |

The only difference within a comparison pair is `harbourCinema=0`. Removing that parameter restores cinema. Neither selection writes a graphics preference. The older `harbourPolish=0` comparison still selects the version before the previous finish. An explicit `film=0` still requests direct rendering.

## Four visible changes

1. **Crosslight at the Exchange.** The daytime key is 23.5 degrees above the horizon, from the right of the starting view. The runtime sky projection moves the photographic disk with the key and keeps the horizon level. The afternoon key, cool fill and larger filtered shadow map give the arcade, boots and elevated route distinct areas of light and shade. The cape and armour use the existing animated normals for their edge light.
2. **Glass, metal and asphalt.** Reflections trace current scene colour and depth on the surfaces that request them. For off-camera buildings the shader uses the surviving floors in the district height map. The shared sky supplies the distant return. A road wear survey, aggregate and local depressions control the damp highlights. Transparent foyers keep their sightlines. Curved towers, dark panes and retained windows have separate glass coverage. Brushed trim redistributes the existing direct highlight.
3. **Air between buildings.** The final pass integrates the marine layer along each view ray, leaving nearby detail clear. The sun pass samples the same shadow map used by the geometry and ends at visible surfaces. It requires both lit and shaded air. At night it gives way to light from the local street grid. The normal material fog is suspended only inside the HDR draw and restored immediately afterwards.
4. **One film curve.** The existing output pass applies the incident exposure once, rolls off highlights, protects greens and separates warm light from cooler shadows. Bloom is limited to high-energy samples. The existing display colour conversion, camera and DOM controls remain in place. There is no letterboxing, new camera movement or depth-of-field filter.

## Settings and limits

Patrol uses an explicit time or quality from the URL first and fills omitted values from the save. A new profile defaults to Medium. The live quality and time controls retain the existing save behavior. The camera motion setting does not select the renderer. The profile is initialized even for a saved Low setting and a Day start.

| Preset | Shadow map | Optical resolution per axis | Reflection steps | Sun samples | Contact samples |
| --- | ---: | ---: | ---: | ---: | ---: |
| Low | 1536 | 31.7% | 13 | 9 | 8 |
| Medium | 3072 | 50% | 23 | 18 | 13 |
| High | 4096 | 62.5% | 32 | 28 | 18 |

These are configured limits. The three screen passes reuse one scene draw. Medium and Low now do more work. Full cinema requires the patrol WebGL2 path and float colour targets. A missing float extension or caught renderer failure logs a warning and leaves direct rendering available. The existing loopback diagnostic snapshot exposes the active film profile, quality, time, frame counts and configured samples.

Screen reflections cannot recover hidden moving objects. Outside the frame the building return is a simplified approximation. Shaft coverage ends at the local shadow map. The sun position and settings are source decisions. No in-game visual comparison, shader compilation, gameplay test, frame-rate measurement, preview or release build was run for this pass.

## Development checkpoints

The original [pre-finish](../../archive/iron-harbour-before-finish-20261229T1610) and [post-finish](../../archive/iron-harbour-finish-20261229T1631) snapshots remain intact. This pass also has [before cinema](../../archive/iron-harbour-before-cinema-20261229T1655) and [after cinema](../../archive/iron-harbour-cinema-20261229T1714) source checkpoints. Packaged Iron Covenant and its launch selection are unchanged.

