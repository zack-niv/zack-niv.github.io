# Scanned props: licences and sources

`props.bin` (geometry), `col.*` and `nrm.*` (one texture atlas) are packed by `tools/pack.py`: simplified to three detail
levels, re-centred, atlased. Read by `js/render/props.js` with `?look=props`.

## Attribution required

| Prop | Source | Licence |
|---|---|---|
| shoe_midnight, shoe_beach, shoe_street, shoe_white, shoe_sand | "Materials Variants Shoe", (c) 2021 **Shopify**, from the Khronos glTF Sample Assets: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/MaterialsVariantsShoe | **CC BY 4.0**: https://creativecommons.org/licenses/by/4.0/ . Changes: simplified, re-textured into an atlas, two further colourways repainted from the originals (white, sand), tinted in the game; the pictures of it on the shop's signs are renders of the same model |

## No attribution required (credited with thanks)

| Prop | Source | Licence |
|---|---|---|
| rubber_boots (as rubber_boot: made colour-neutral, the printed name painted over), croissant, hamburger_buns, lemon, wicker_basket_01, cardboard_box_01, wooden_cutting_board, potted_plant_04 | **Poly Haven**, https://polyhaven.com/models | CC0 1.0 |
| pretzelbun, campagne, bagel, milkroll, oatroll, baguette, applepie, poppyroll | **ambientCG**, "3D Bread" scans 002, 003, 005, 007, 010 to 013, https://ambientcg.com | CC0 1.0 |
| loafer, boot, pump, canvas, canvas_white | made for this game (`tools/shoes.py`) | ours |
| melonpan, currypan, shokupan, jam, ice_strawberry, ice_matcha, ice_blue, ice_mango | made for this game (`tools/pack.py`) | ours |
| `print.*` (the bakery's and the shoe shop's signs, menus, price cards, posters, shoe boxes; Ashioto Shoes is an invented brand) | made for this game: photos rendered from the props above (`tools/photos.py`), laid out in `tools/print.html`, drawn by `tools/print.js`. Lettering: Noto Sans JP, Noto Serif JP, Inter, Klee One | ours; fonts SIL OFL 1.1 |

## Namba CITY set (`city/`)

`city/props.bin` and `city/col.*` are packed by `tools/pack_city.py`, the shop names (`city/signs*.bin`) drawn by `tools/signs.js` and turned into a distance field by `tools/signs.py`. Read by `js/render/props.js` and `js/world/env/citykit.js`.

| Prop | Source | Licence |
|---|---|---|
| ceramic_vase_01 to 04, antique_ceramic_vase_01, jug_01, wooden_bowl_01, tea_set_01, throw_pillows_01, boombox, gamepad, mantel_clock, wall_clock, watch, hat, pot, planter | **Poly Haven**, https://polyhaven.com/models | CC0 1.0 |
| mq_coat, mq_skirt, mq_jacket, mq_casual (mannequins), g_jacket, g_knit, g_tee, g_suit, g_skirt, g_jeans (clothes on hangers) | cut from this game's own people, see `../humans/LICENSE.md` (MakeHuman, CC0) | CC0 1.0 |
| fold3, fold5, bag_hand, bag_tote, bag_small | made for this game (`tools/pack_city.py`) | ours |
| `signs*.bin` (invented shop names) | made for this game. Typefaces from Google Fonts: Jost, Playfair Display, Bebas Neue, Cormorant Garamond, Montserrat, Josefin Sans, Cinzel, Italiana, Outfit, DM Serif Display, Shippori Mincho, Quicksand, Oswald, Zen Maru Gothic, Noto Sans JP | SIL OFL 1.1 |
| the same, in Yellowtail | Google Fonts | Apache 2.0 |

## Stations (`../scans/platform.*`, `granite.*`, `limestone.*`)

Floor and wall photographs, cut and toned by `../scans/tools/station.py`. Used by `js/world/arch/terminal.js`.

| Texture | Source | Licence |
|---|---|---|
| platform (concrete_pavement_02) | **Poly Haven**, https://polyhaven.com/a/concrete_pavement_02 | CC0 1.0 |
| granite (Granite005B, Granite002B), limestone (Tiles139) | **ambientCG**, https://ambientcg.com | CC0 1.0 |
