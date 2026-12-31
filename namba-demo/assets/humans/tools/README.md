# People builder (`?look=people`)

Builds the textured crowd in `../people/`: seven adults (3 men, 3 women and Aya), one GLB per gender (three or four meshes x three LODs,
one 60-bone skeleton, six clips) and one colour atlas per person (1024 px and 512 px webp).

    python -I build.py --anny <anny data> --mh <asset pack> --node-modules <dir with meshoptimizer> \
        --old <folder with humans_m.glb / humans_f.glb> --out <folder> --work <scratch> [--png <folder>] [--rigs m|f] [--only M_Suit,F_Skirt]

About one minute per gender. `--png` also writes the atlases lossless (source for GPU-native compression).
Needs Python with numpy, scipy, pillow, trimesh, embreex and xatlas, and Node with `meshoptimizer` 1.3.

| File | What it does |
|---|---|
| `people.py` | who the seven people are: body shape, face, skin, hair, clothes, tint classes |
| `build.py` | MakeHuman body + fitted clothes, hidden-surface removal, retargeting of the old clips, LODs, face masks |
| `bake.py` | atlas bake: skin, hair, cloth detail, ambient occlusion, brows, hairline shade |
| `write.py` | quantised GLB and the atlas images |
| `simplify.mjs` | meshoptimizer call |
| `glb.py` | small GLB reader |
| `splice.py` | puts one rebuilt person into the shipped GLB |

## What the runtime relies on

* Bone names and bone axes are those of `humans_*.glb`; joint positions are the real ones of the new bodies. Clips made in code
  (sit, phone, eat...) therefore work unchanged. `FootL/R` stay controls under `Root`; the shins are solved to reach them.
* Atlas alpha is data, never premultiply it: below 0.4 = hair cut-out, 0.6 = keep the texture's colour, 1.0 = take the person's tint.
  Tinted cloth and hair are grey detail with a linear mean of 0.5. Islands have an 8 px gutter at 1024 px.
* `_MAT` = (tint class, part). Part 20 is the fitted face mask (`BIT.MASK + 1`).
* Mesh extras: `mats` (name, tint, gain, roughness), `mid` (y offset of the positions), `atlas`. Scene extras: `height`, `cap`.

## Someone seen from a metre away (`hd`, today only Aya)

* `hd=6.5` in `people.py`: her face gets 6.5 x the texels per metre of the rest (about 420 px across instead of 130), every triangle of the mouth,
  more triangles for face and hair, upper lashes, a fringe (`fringe()` in `build.py`), a rounder crown, and a dark strip behind the lips.
* Two shapes as int8 offsets of `shape` metres, vertex attributes `_SMILE` and `_LID` of the near mesh: the game drives them (js/npc/render.js `_face`).
* Mesh extra `eye` = centre of the left eye and radius: up close the game draws iris, pupil and highlight itself (js/npc/humans.js FACE).
* A phone loads the full 1024 px picture of these people (humans.js `HD`), so their `.astc.bin` is written at 1024.
* To change only her: build with `--only F_Aya`, then `splice.py` puts her three meshes into the shipped GLB and leaves everybody else untouched.

## Sources (all CC0 1.0)

* MakeHuman base mesh, targets and skin weights, taken as data from the PyPI package `anny` 0.6.2 (`mpfb2` data folder, its LICENSE.md is CC0).
  None of that package's code (Apache 2.0) is used or shipped.
* MakeHuman system assets, https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
  Every asset below carries the notice "This asset was explicitly released as CC0 in september 2020" in its own files.
  * skins: young_asian_male, middleage_asian_male, young_asian_female, middleage_asian_female
  * hair: short01, short02, short04, bob02, long01, ponytail01
  * clothes: male_elegantsuit01, male_casualsuit02, male_casualsuit03, male_casualsuit05, female_elegantsuit01, shoes03, shoes04, shoes05
  * eyelashes: eyelashes01
  * eyebrows: eyebrow001, eyebrow004, eyebrow005, eyebrow008, eyebrow010, eyebrow012; eyes: low-poly with brown_eye
* Animation clips: Quaternius (CC0), from `humans_*.glb`. A small logo printed on male_casualsuit02 is painted out.

## GPU textures

`people/<name>.bc7.bin` (1024) and `people/<name>.astc.bin` (512) are the same atlases as ready-to-upload GPU blocks, written from the
lossless PNGs with `assets/props/tools/gputex.py`. The `.webp` files are the fallback for a GPU that reads neither format.
