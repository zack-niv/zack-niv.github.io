# Audio credits

## Crowd recordings (`crowd/*.mp3`)

Each loop is a 20 s excerpt of a field recording by **maciej janasik (via radio aporee)**, published on the Internet
Archive. The licence for all three is **Public Domain Mark 1.0** (<http://creativecommons.org/publicdomain/mark/1.0/>);
that is the `licenseurl` shown on each Internet Archive listing, which is where this licence statement comes from.
Attribution is not legally required for public domain material; credit is given as a courtesy. The files were
level-adjusted, cut into seamless loops and re-encoded as MP3.

| Loop | Place | Recording | Source |
| --- | --- | --- | --- |
| `food_*` | Hanshin department store basement (B1) food hall, Umeda, Kita Ward, Osaka; recorded 2013-03-31 17:52 JST | "Osaka northern downtown, Umeda district, Hanshin deparment store, level B1 - level b1" | <https://archive.org/details/aporee_17312_20151> (file: <https://archive.org/download/aporee_17312_20151/store05.mp3>) |
| `arcade_*` | Shopping arcade, Nanba district, Osaka; recorded 2013-03-31 13:42 JST | "Osaka Nanba district, shopping arcade - Takoyaki stall" | <https://archive.org/details/aporee_17376_20222> (file: <https://archive.org/download/aporee_17376_20222/takoyaki.mp3>) |
| `station_*` | Osaka Station (Umeda), Kita Ward, Osaka; recorded 2013-03-31 18:53 JST | "Osaka Station, escalator by baggage lockers - escalator voice" | <https://archive.org/details/aporee_17271_20110> (file: <https://archive.org/download/aporee_17271_20110/esc.mp3>) |

Licence, as recorded in the project's source notes: "Public Domain Mark 1.0 (the item's licenseurl field on
archive.org)". Caveat from the same notes: the Public Domain Mark is an assertion that the work is already free of
known copyright; it is not a waiver by the creator, and the uploader (radio aporee) did not state CC0.

## Train arrival recording (`train/morinomiya_arrival_mono.mp3`, played by default on the Nankai and Midosuji lines; `?synthtrains` turns it off)

A 25 s excerpt (original timeline 155.3 s to 180.35 s, with 0.4 s fades) of a field recording by **maciej janasik (via radio aporee)**: a train
arriving and stopping at the platform of Morinomiya station, Osaka Metro, Osaka. The licence is **Public Domain Mark 1.0**
(<http://creativecommons.org/publicdomain/mark/1.0/>); that is the `licenseurl` shown on the Internet Archive listing, which is where this licence statement comes
from. Attribution is not legally required for public domain material; credit is given as a courtesy. The excerpt was cut from the item's Ogg Vorbis derivative,
downmixed to mono, resampled to 24 kHz and re-encoded as MP3 (the same chain as the crowd loops). The excerpt was also edited: background station announcements were removed by filtering and partial resynthesis.

| Clip | Place | Recording | Source |
| --- | --- | --- | --- |
| `train/morinomiya_arrival_mono.mp3` | Morinomiya station platform, Osaka Metro, Chuo-ku, Osaka; recorded 2013-04-30 | "Osaka, Morinomiya subway station, platform - passengers gathering at the platform" | <https://archive.org/details/aporee_17612_20490> (file: <https://archive.org/download/aporee_17612_20490/platforma.mp3>) |

Licence, as recorded in the project's source notes: "Public Domain Mark 1.0 (the item's licenseurl field on archive.org)". The same caveat applies as for the crowd
recordings above (an assertion that the work is free of known copyright, not a waiver by the creator).

## Train departure recording (`train/tokyo_departure_mono.mp3`, played by default on the Nankai and Midosuji lines; `?synthtrains` turns it off)

A 25 s excerpt (original timeline 0 s to 25 s) of **"Japan_Tokyo_Train_Station_Platform_Train_Departing_Into_Tunnel.wav"** by **RutgerMuller** on Freesound
(sound 364875, <https://freesound.org/people/RutgerMuller/sounds/364875/>): a train leaving a Tokyo station platform into a tunnel. The licence is
**Creative Commons 0** (<https://creativecommons.org/publicdomain/zero/1.0/>), as shown on the Freesound page; attribution is not required and is given as a courtesy.
The excerpt was cut from the page's MP3 preview, downmixed to mono, resampled to 24 kHz, given a 0.15 s fade-in and a 2 s fade-out, and re-encoded as MP3 at 64 kbps.
No announcement, chime or beep is in the window (the uploader's tags mention them; they sit after 35 s, outside the cut).

## Announcement and other voices (`voice/*.mp3`)

Announcement and other spoken lines are AI-generated speech (Google Gemini TTS, voice "Zephyr" for announcements;
other Google voices for staff and passers-by). No human voice recording is used.

## Music, chimes and effects

Music, chimes, jingles and sound effects are synthesized by the game itself (`js/audio/`); they are not recordings.
