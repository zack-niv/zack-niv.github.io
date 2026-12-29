# Surface scans: licence and sources

Derived from **ambientCG** (https://ambientcg.com, Lennart Demes), released under
**CC0 1.0 Universal**: https://creativecommons.org/publicdomain/zero/1.0/ (no attribution required; credited with thanks).

| File | Source |
|---|---|
| marble.webp | Marble005 |
| granite.webp | Granite002A |
| terrazzo.webp | Terrazzo005 |
| concrete.webp | Concrete034 |
| travertine.webp | Travertine009 |
| oakfloor.bc7.bin / oakfloor.astc.bin | WoodFloor051 (colour only; GPU block format, written by `assets/props/tools/gputex.py`) |

Each webp file is one grey 512 x 1536 picture: luminance over its mean (low frequencies evened out), fine height,
roughness deviation, stacked top to bottom. Read by `js/render/textures/scan.js`.

`platform.*`, `granite.*`, `limestone.*` (stations): see `../props/LICENSE.md`, section Stations.
