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

## Namba Parks 6F restaurant set (`dine/`)

`dine/props.bin` and `dine/col.*` are packed by `tools/pack_dine.py`, `dine/surf.*` (walls, floors, wood, cloth) by `tools/surf.py`, `dine/signs*.bin` by `tools/signs_dine.js` and `tools/signs.py`. Read by `js/render/props.js`, `js/render/dinemat.js` and `js/world/env/dinekit.js`.

| Part | Source | Licence |
|---|---|---|
| pot_copper (brass_pot_02), pan_copper (brass_pan_01), bowl_wood (wooden_bowl_02), pot_clay (ceramic_pot), jug_metal (metal_jug), ginger (food_ginger_01), lime (food_lime_01), sweet_potato | **Poly Haven**, https://polyhaven.com/models | CC0 1.0 |
| surfaces: ash_veneer, japanese_cedar_planks, smoked_walnut_veneer, white_oak_veneer, clay_plaster, granite_tile, rough_linen, tatami_mat_borderless, rectangular_facade_tiles, stone_tile_wall | **Poly Haven**, https://polyhaven.com/textures | CC0 1.0 |
| all dishes (`d_*`), the pieces of tempura (`t_*`), the paper surface | made for this game (`tools/food.py`, `tools/dishes.py`, `tools/surf.py`) | ours |
| printed menus and wall strips (invented dishes and prices), names of the restaurants (invented) | made for this game (`tools/menu.js`, `tools/signs_dine.js`). Typefaces from Google Fonts: Yuji Syuku, Shippori Mincho, Dela Gothic One, Kaisei Decol, Zen Maru Gothic, Potta One, Jost | SIL OFL 1.1 |

## Stations (`../scans/platform.*`, `granite.*`, `limestone.*`)

Floor and wall photographs, cut and toned by `../scans/tools/station.py`. Used by `js/world/arch/terminal.js`.

| Texture | Source | Licence |
|---|---|---|
| platform (concrete_pavement_02) | **Poly Haven**, https://polyhaven.com/a/concrete_pavement_02 | CC0 1.0 |
| granite (Granite005B, Granite002B), limestone (Tiles139) | **ambientCG**, https://ambientcg.com | CC0 1.0 |

## The canyon (`../canyon/`)

`stone_*.bin` is packed by `../canyon/tools/pack_stone.py`, `green*` by `../canyon/tools/pack_green.py` (pictures of the plants, rendered from the models by `green.py`), `stand/*` by `../canyon/tools/pack_stand.py`. Read by `js/world/outdoor/stone.js`, `js/world/outdoor/greenery.js` and `js/render/props.js` with `?look=canyon`.

| Part | Source | Licence |
|---|---|---|
| stone, soil and bark: sandstone_blocks_04, sandstone_blocks_05, old_sandstone_02, stacked_stone_wall, granite_tile_03, brown_mud_leaves_01, japanese_camphor_bark | **Poly Haven**, https://polyhaven.com/textures | CC0 1.0 |
| plants: jacaranda_tree, island_tree_02, tree_small_02, searsia_lucida, othonna_cerarioides, didelta_spinosa, fern_02, shrub_01, grass_medium_01, periwinkle_plant, pachira_aquatica_01 | **Poly Haven**, https://polyhaven.com/models | CC0 1.0 |
| coffee stand: carrot_cake, strawberry_chocolate_cake, metal_jug, bar_chair_round_01, wooden_stool_01 | **Poly Haven**, https://polyhaven.com/models | CC0 1.0 |
| ice_black, ice_latte, cup_paper, cup_stack, bean_bag, jar_beans, beans (STRATA is this game's invented coffee stand) | made for this game (`../canyon/tools/pack_stand.py`) | ours |
