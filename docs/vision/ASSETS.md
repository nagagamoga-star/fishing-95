# Saltwake assets and tools

Every shipped texture, HDRI, model, and tool used for the visual rebuild. Licences were checked on 1 January 2027.

## Poly Haven (CC0)

Poly Haven’s licence page, https://polyhaven.com/license, states that all HDRIs, textures, and models are CC0. Attribution is not required. Files were downloaded from `dl.polyhaven.org` after confirming each asset on `api.polyhaven.com`.

| Asset | Source | Use |
|---|---|---|
| Coast Sand 01, Rob Tuytel | https://polyhaven.com/a/coast_sand_01 | Sand colour, normal, roughness |
| Brown Mud Leaves 01, Rob Tuytel | https://polyhaven.com/a/brown_mud_leaves_01 | Mud maps, held for later blending |
| Bark Brown 02, Rob Tuytel | https://polyhaven.com/a/bark_brown_02 | Mangrove bark |
| Leafy Grass, Charlotte Baglioni | https://polyhaven.com/a/leafy_grass | Grass map, held for later blending |
| Grass Medium 01 | https://polyhaven.com/a/grass_medium_01 | Shore grass clumps, with the CC0 alpha map |
| Dead Tree Trunk | https://polyhaven.com/a/dead_tree_trunk | Driftwood on the spit |
| Kloppenheim 06 (Pure Sky) | https://polyhaven.com/a/kloppenheim_06_puresky | Day reflections |
| Qwantani Sunset (Pure Sky) | https://polyhaven.com/a/qwantani_sunset_puresky | Sunset reflections |
| Dikhololo Night | https://polyhaven.com/a/dikhololo_night | Night reflections |
| Kloofendal Overcast (Pure Sky) | https://polyhaven.com/a/kloofendal_overcast_puresky | Rain and storm reflections |

Venice Sunset was downloaded first and then rejected: its skyline is a city, not a Queensland estuary. It is not shipped.

1K maps are used so the phone download stays reasonable. Grass and driftwood textures were resized to 512 px. KTX2/Basis compression was not available in this environment (`toktx` / `basisu` were not installed), so the maps ship as JPEG and PNG.

## Original models

Built in Blender 5.2.6 LTS. Original work for this project, not scanned from a game.

Scripts:

- `scripts/blender/build_saltwake.py` — first-pass models
- `scripts/blender/rebuild_round2.py` — fish cross-sections and earlier heroes
- `scripts/blender/rebuild_round3.py` — clothed fisher, estuary fish, leaf texture
- `scripts/blender/rebuild_mangroves.py` — four structurally different mangroves
- `scripts/blender/rebuild_heroes.py` — earlier hero pass

Shipped models:

- `fisher.glb` — proportioned figure with hat, shirt, shorts, shoes, vest, and idle/walk/cast/reel/twitch/talk/kayak actions
- `kayak.glb` — hull, cockpit, seat, footrests, hatch, paddle
- `mangrove_0.glb` — red mangrove with arching prop roots
- `mangrove_1.glb` — grey mangrove with a field of pencil pneumatophores
- `mangrove_2.glb` — leaning mangrove with aerial drop roots
- `mangrove_3.glb` — young sapling
- `jack.glb` — mangrove jack: deep compressed body, copper flank, dark eye band, spiny dorsal, projecting jaw
- `barra.glb`, `bream.glb`, `minnow.glb`, `flathead.glb`
- `jetty.glb`, `rod.glb`

`mangrove_leaf.png` is an original leaf card with alpha, written by `rebuild_round3.py`.

Blender’s glTF exporter reported Draco and MeshOptimizer as available. The shipped GLBs are uncompressed so the browser loader stays simple.

## three.js

https://github.com/mrdoob/three.js — MIT. Runtime renderer, GLTFLoader, RGBELoader, EffectComposer, UnrealBloomPass, OutputPass.

## Tools evaluated

| Tool | What happened |
|---|---|
| Blender 5.2.6 headless | Ran. Built and exported the models above. |
| Poly Haven | Ran. Downloaded the CC0 maps and HDRIs listed here. |
| three.js Water / Sky addons | Present in the package. The estuary uses an original water shader plus HDRI reflections, because the Water addon’s planar pass is costly on phones. |
| Hunyuan3D, UniRig, MapAnything | Not installed in this environment. Not run. |
| Terrain3D, Jolt, Effekseer, Recast | Not run. Walking stays on the existing heightfield. |
| Copernicus Sentinel-2 / Queensland open imagery | Not draped. No openly licensed tile that matched this fictional spit was fetched and verified, so the terrain uses the sand maps instead of satellite imagery. |
| Google, Apple, Bing imagery | Not used. |

## Satellite overlay

Skipped, and said so here: no verified open aerial image was applied.
