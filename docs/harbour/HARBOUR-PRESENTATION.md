# Harbour character and reaction pass

The starting source is preserved in `archive/iron-harbour-detail-20261229T1740`. The completed source is in `archive/iron-harbour-presentation-20261229T1750`. Both rely on the existing project assets and dependencies.

- [Presentation enabled](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance)
- [Previous city detail checkpoint look](http://127.0.0.1:5220/?patrol=1&harbour=1&time=day&motion=performance&harbourPresentation=0)

These URLs assume the development server is available. Use a fresh page load. The query flag applies to all four phases and does not persist. Harbour Cinema and the previous city details remain enabled in both links.

1. The existing fibre and plate shaders gain curvature-sensitive edge polishing, roughness variation, cloth relief, grazing sheen and a second stitch track. The seam mask follows UV boundaries. The supplied model and textures stay in place.
2. The drape shader reads the existing bone influences to offset rendered cloth at the neck, shoulders, chest and cape. Breathing and weight shifts are small changes to fabric over the current pose. The existing cloak springs still drive the main movement. Reduced and off motion disable the additional offsets. Boot occlusion splits into heel and forefoot using the existing ground sample. Armour highlights use the active gauntlet, beam and contact lights.
3. Cut sidewalls of Harbour panels receive separate thickness UVs and tints. Existing glass fragments gain rotating highlights, mineral dust and metal smoke have different lift and dissipation, spent chips lose spin, and the concrete transfer mask gains radial abrasion. Traffic paint and glass carry a local mark for the latest confirmed hit per vehicle. Repair and reset clear it. No new solver parts were created.
4. Confirmed radial releases and qualifying area impacts drive up to three short-lived wave fronts. They affect cape displacement and existing visual dust and sparks. Ground-to-air and landing transitions can emit short puffs from the current pool. Existing power lights produce a local reflection on nearby glossy surfaces. No additional lights or render passes are required.

The contact response is a visual approximation. There is no cloth simulation, extra physical collision, vehicle mesh deformation or persistent projected wall damage. Small cloth offsets do not change the shadow caster. Warm and cool ambient lighting, exposure, camera, casting, game rules and historical packages are outside this pass.

Source work only. Compilation, shader compatibility, seam placement, close-up alignment, motion, timing, frame cost and gameplay remain unverified under the no-testing request.

