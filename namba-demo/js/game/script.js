// =============================================================================
// All the words. Tone: warm, curious, a little funny, never stressful.
// Kept in one place so the voice stays consistent and is easy to edit.
// (Demo build: ONE quest — lunch at Tempura Daikichi, Namba Parks 6F.)
// =============================================================================

export const QUESTS = {
  tempura: { text: 'Meet Aya at Tempura Daikichi', textJa: '天ぷら大吉でアヤと合流', detail: 'Namba Parks, 6F. She\'s already in the queue.' },
  coffee: { text: 'Iced coffees for the ride', textJa: '電車用のアイスコーヒー', detail: 'Optional. The coffee stand in the Parks canyon, 2F.' },
  // v25: leg 2 ends at the Midosuji subway line (red, B1 gates), not at the Nankai gates. made / lost = the quest's closing notes (story.js leg2Done)
  train: { text: 'Catch the Midosuji line', textJa: '御堂筋線に乗る', detail: 'Track 2, Midosuji line for Umeda / Shin-Osaka, B2. Tap in at the red gates, B1.', detail2: 'Track 2, Midosuji line for Umeda / Shin-Osaka, B2. Step in when the doors open.', made: 'You made the Midosuji line.', lost: 'The Shinkansen left without you.' },
};

// The demo's destination and pacing knobs.
export const DEMO = {
  slot: 'parks_6Fdw03',
  coffeeSlot: 'parks_cyn01',        // v25: leg 2's coffee: STRATA Coffee, the stand in the open-air Parks canyon (2F). v4-v24: 'city_1e12' (Namba CITY 1F) — the ?lodestone arc keeps asking for that one (story.js _coffeeSlot)
  classicCoffeeSlot: 'city_1e12',   // the old arc's errand café (Namba CITY 1F, at the foot of the esc_city_b escalators)
  // v6 pacing (item 9): the ordinary map has to be FELT for ~2-3 min before Lodestone (real statistics need a real
  // "before"), and Aya's "Where are you??" must not arrive while the player is still taking in the station (item 1)
  // v10 (V10.md): no fixed-clock beats. offerAt is only the never-stall safety cap (logged as 'story:timer' if it fires)
  offerAt: 240,                     // real seconds of play: the hard cap — nobody stays stuck forever (was 195 / 210)
  offerMin: 100,                    // ...and never before this (asking for help / answering her check-in while lost)
  whereMin: 95,                     // check-ins never before this (the player is still taking in the station)...
  checkinsPerLeg: 2, checkinGap: 60,// ...at most 2 per leg, 60 s apart (v14: was 40), and only when behind expectation or really lost
  engageQuiet: 90, engageGap: 110, engageGapAfter: 80,   // after Lodestone: a little sparser (the app talks too)
    // v11: a light text after N s of no contact while you walk. v14 (playtest: "Aya's communication is too intensive,
    // widen it"): 38/40/45 → 70/75/80 s, so a quiet walk stays quiet for over a minute
  openingBreath: 2.4,               // v14: seconds between her ack and the next opening question (was 0.9)
  coffeeBreath: 10,                 // v14: the latte ask waits for this long a pause after Meet (was: the moment she was free)
  photoQuiet: 20,                   // v14: the 📸 ask inside Namba CITY waits for this much quiet (was 8 s)
  floorsM: 150,
  cityDwell: 40,                    // v10 critic: ...or this long in CITY since her tip (slower walkers meet Lodestone before the cap)
  parksNearM: 300,                  // v10: Daikichi leg — in CITY with Daikichi this close by foot = the Parks bridge is ahead                     // v10: latte leg — in Namba CITY, a floor away from the café and within this many metres
  introYaw: -1.35,                  // the opening glance (radians): across the platform at the rapi:t
  introHold: 4.6,                   // seconds the player is held for the opening look
  arriveRadius: 7.5,                // metres from the door point: the arrival moment begins
  // v9 (notes/v9-progression.md): patience — Aya waits for answers, nudges, then follows up naturally
  // v24: these are replaced by openGuardS / helloPlanS below (active seconds; walking no longer withdraws a question) — kept for the old arc's reading only
  helloNudge: 30, helloNudgeM: 45,  // (v9-v23) "hello?? 👀" after 30 s or 45 m walked without an answer
  helloGiveUp: 12, helloGiveUpM: 25, // (v9-v23) ...then she sends the plan anyway 12 s (or 25 m) after the nudge
  meetGiveUp: 18, meetGiveUpM: 25,  // (v9-v23) Meet's chips withdrawn after 18 s / 25 m: this is what took the owner's pills away
  latteGiveUp: 25,                  // the latte question: silence = yes (chips withdrawn)
  whereNudge: 25, whereGiveUp: 45,  // "Where are you??": nudge, then she sends Lodestone anyway
  offerGrace: 15,                   // the 195 s fallback waits up to this long for a fresh question / the café counter
  aheadFrac: 0.3,                   // (v9) reaching Parks (or < 30% of the start distance left) before any offer
  orderCool: 20,                    // no "Where are you??" within this long of buying her latte
  // v22: the mission (mission.js): leg 1 = seats held seatsS s from Aya's "meet me" text; leg 2 = the Midosuji train for the Shinkansen leaves trainS s after the lunch beat (v25; was the Koya express)
  // v25: trainS 420 -> 600: leg 2 is Daikichi -> STRATA Coffee in the Parks canyon -> the Midosuji South Gate (~505 m, 86 m of it on escalators). A walker who never runs, orders (20 s)
  // and walks on the escalators needs ~448 s (nav metres x 1.08 at 1.5 m/s, escalators at 1.325 m/s) = 25 % of the clock to spare; with no coffee ~344 s. The old 420 s gave 27 % on the no-coffee Nankai route.
  // v25 final QA: a walker on rails measured 467.5 s with coffee (22 % to spare), too thin for a first-time player who reads signs, and a missed train scores 0. 600 -> 720: a player 1.5x slower than
  // the rails walker still makes it with coffee; the clock still costs 10 points a second, so pace matters for the board. The score service accepts legs up to 720 s (tools/scores/api/_lib.js TRAIN_T).
  seatsS: 480, trainS: 720,
  platPlace: 't:tp_m_plat2', platAt: ['B2', -111.5, -130], track: 'm_track2', trackWrong: 'm_track1',      // v26: leg 2 ends aboard a Track 2 train (js/game/ride.js); once tapped in, the phone's destination and the ladder point at the platform
  // v26: at the gate tap the Track 2 services are laid out from that instant: doors open 28 s after it, stay open 21 s, then every 79 s. holdM / holdOutM: before
  // the tap no Track 2 train runs while the player is this near the Midosuji concourse (nothing of it can be seen or heard from there when it starts)
  cue: { open: 28, dwell: 21, headway: 79, n: 14, swap: { nakatsu: 'shinosaka' } }, holdM: 60, holdOutM: 90,
  gatesPlace: 't:tp_m_sgate',      // v25: leg 2's finish in the phone's list: Midosuji Line, South Gate (a transit place in Maps). v22-v24: 't:tp_nk_gate'
  helpGap: 60, photoGap: 15,         // v22: Aya's "want me to look?" at most once per helpGap s; the 📸 button's cooldown
  // v23: the stall ladder (story.js _ladderTick). Progress = the smallest nav distance to the CURRENT target seen so far (route metres,
  // escalator metres weigh 0.7 and stair metres 1.6, so a floor change that the route needs counts as progress); it must improve by
  // stallStepM to restart the window. No improvement for stallS s = a stall; messages at least stallS s apart. stallNowS: "stuck right now"
  // for the seats / train warnings. stallNearM: this close to the target (by foot) she stays quiet. gatesAt: the Midosuji South
  // Gate as a nav goal (B1; the gate line g_m_south is z = -80 and the free concourse is z > -80, so this is 4 m in front of it, on the free side;
  // near places.js tp_m_sgate). v22-v24 it was the Nankai Central Gate: ['3F', -16, -73].
  stallS: 75, stallNowS: 30, stallNearM: 25, stallStepM: 15, gatesAt: ['B1', -116, -76],
  // v24 (Aya pacing; owner, v23 iPhone: "Aya is rushing into things so I get a flood of messages, and before I start replying, the canned
  // replies are gone"). The rules live in story.js (PacedAya); every number is here. "active" seconds = story.at: the clock runs only while
  // the game is live, the tab visible, the phone DOWN, no cut-scene, and not within activeQuietS s after an Aya bubble (R6).
  // R1 one beat at a time: <= beatMax bubbles (the opening hello / ack / meet may be 3), each preceded by "typing" for
  //    clamp(typeBase + typePerChar x characters, typeMin, typeMax) s, bubbles of a beat >= beatGapS apart, and never more than burstMax
  //    bubbles inside any burstWinS s (a direct answer waits for the window rather than make a third)
  typeBase: 0.9, typePerChar: 0.035, typeMin: 1.2, typeMax: 3.2, beatMax: 2, beatGapS: 2.2, burstMax: 2, burstWinS: 10,
  // R2 an unprompted beat waits this long after her last bubble AND after the player's last reply (a direct answer does not); urgent ones
  //    (the seats / train warnings) wait urgentQuietS
  quietS: 12, urgentQuietS: 6,
  // R3 an unanswered question's pills are protected for openGuardS active s (no unprompted beat); then ONE short nudge, and the other beats
  //    stay held another afterNudgeS active s. The pills stay until answered or moot. lapseS = the safety net for the optional questions
  //    (coffee, "you ok?", the photo offer): pills withdrawn after that many active s of silence, logged 'moot: lapsed'
  openGuardS: 40, afterNudgeS: 20, lapseS: 120,
  // hello unanswered: the nudge at openGuardS, then the plan goes out anyway helloPlanS active s later (hello is superseded, logged)
  helloPlanS: 25,
  // R6 no active time within this many seconds after an Aya bubble
  activeQuietS: 6,
  // R7 an unprompted beat waits while a hint that points at the phone is on screen, at most this long (then it comes anyway)
  coachWaitS: 10,
};
// v9: Zack's call pending — can the player refuse the latte? (false = two yes-flavoured chips)
export const LATTE_REFUSABLE = true;

// Aya's texts (v2 words, unchanged). v3: they are gated on the player — a question carries reply chips and the
// next beat waits for the answer (or for a location / state), see story.js. `lost: true` on a reply = the player
// asked for help, which is what earns the Lodestone offer.
export const AYA = {
  hello: { id: 'hello', text: 'Landed?? Welcome to Osaka! 🛬',
    replies: [{ id: 'yes', text: 'Just landed! 🙌' }, { id: 'huge', text: 'Yes! This station is HUGE 😵' }] },
  meet: { id: 'meet', text: 'Meet me at Tempura Daikichi. Namba Parks, 6F! I\'m already in the queue 🍤', place: 'parks_6Fdw03',   // v5: + a place link card
    replies: [{ id: 'omw', text: 'On my way! 🏃' }, { id: 'lost', text: 'Which way?? 😵', lost: true }] },        // v9: she waits for an answer
  // v9: patience and answers
  helloNudge: 'hello?? 👀 did you land?',
  // v24: the one nudge for the "meet me" question (she never withdraws it), and the very short re-ask when a photo exchange sat between her question and
  // your answer (askBack[<question id>] or .default; the same pills come back with it)
  meetNudge: 'psst, tap my link 👆 it opens the map',
  askBack: { meet: 'so, are you coming? 🏃', default: 'so?? 👀' },
  helloAck: { yes: 'yay!! 🎉', huge: 'it\'s a whole city down there 😂' },
  meetAnyway: 'ok I\'ll assume you landed 😂 ',
  meetLost: 'lol it\'s Namba, everyone\'s lost 😂 start with the Central Gate signs',      // v36: one step at a time; the 📸 comes later, in Namba CITY (AYA.moments)
  coffeeReplies: [{ id: 'yes', text: 'Sure! ☕' }, { id: 'no', text: 'Not today 🙈' }],
  coffeeRepliesYes: [{ id: 'yes', text: 'Sure! ☕' }, { id: 'yes2', text: 'Only for you 😂' }],
  coffeeYes: '🥹🙏',
  coffeeNo: '🥲 ok ok. just come then',
  whereCoffee: { id: 'where', text: 'how\'s my latte coming? 👀 the line is moving',
    replies: [{ id: 'lost', text: 'I\'m lost 😭', lost: true }, { id: 'almost', text: 'Almost there!' }] },
  whereNudge: 'hello?? 👀',
  // v11 (V11.md item 3): Aya has NO shared location. She knows only the time vs how long the walk should take, what you
  // told her, and the photos you send. Internal triggers (behind, wandering, wrong floor, stalled) decide WHEN she checks
  // in; her WORDS are questions and guesses, never sensor facts. Chips: I'm lost / 📸 Send a pic / On my way.
  checkin: {
    floor: { dk: 'you\'re not getting any closer, are you? 😃 it\'s 6F btw, Parks', cafe: 'you\'re not getting any closer, are you? 😃 the café\'s on 1F btw' },
    stalledStation: 'probably still in the station maze lol 😅 where are you?',
    stalled: { dk: 'where are you now? 👀', cafe: 'where are you now? 👀 the café\'s on CITY 1F' },
    away: { dk: 'hmm that\'s taking a while 😅 you\'re heading to Parks, right?', cafe: 'hmm that\'s taking a while 😅 you found Namba CITY, right?' },
    behind: { dk: 'Where are you?? The line is moving. It\'s 6F, Parks, the one with the big green terraces', cafe: 'how\'s my latte coming? 👀 the line is moving' },
  },
  photoChip: { id: 'photo', text: '📸 Send a pic', photo: true },
  // v11 (item 2): the photo beat — she can't see you, so she asks to; the photo shows where you are and she reads it
  // like a local (the true place is fair here: it is in the picture). Recognition lines are built in story.js (_spot).
  photoAsk: { id: 'photo', text: 'send me a pic of something near you 📸 I\'ll tell you where you are',
    replies: [{ id: 'photo', text: '📸 Send photo', photo: true }, { id: 'fine', text: 'I\'m good 👍' }] },
  photoFine: 'ok ok 😌 shout if you need me',
  // v36: the conversation follows the walk. Each moment is said once, when you get to a place where it helps (story.js _moments); time is only the safety net.
  // Aya cannot see you, so she never states where you are; she asks a question only where reply chips come with it (pic, way). Bubbles stay under 70 characters. The lowered phone's card shows two lines (about 30 characters
  // on a phone), so the first 30 carry the instruction. She names what the boards really say: "Namba Parks" from the gate to the bridge, ▼2F at the escalators, red M in leg 2
  moments: {
    gate: { id: 'm_gate', text: 'down to 2F 👇 then the Namba Parks signs' },
    picLead: 'CITY\'s a maze 🛍️',
    pic: { id: 'photo', text: 'send me a pic of a sign or a shop 📸 I\'ll tell you the way',
      replies: [{ id: 'photo', text: '📸 Send a pic', photo: true }, { id: 'fine', text: 'I\'m good 👍' }] },
    picFine: 'ok! Namba Parks signs, all the way. lost? send a pic 📸',
    picAgain: 'send another if you get lost 📸',
    way: { id: 'way', text: 'escalators (fast) or canyon (pretty) up to 6F? 🌿 Parks is next',
      replies: [{ id: 'fast', text: 'Fast way 🏃' }, { id: 'pretty', text: 'Pretty way 🌿' }] },
    wayAck: { fast: 'straight on, escalators to 6F 👆 follow the Namba Parks signs', pretty: 'Canyon Street, garden stairs 🌿 cross the bridge, escalators to 6F' },
    b1: { id: 'm_b1', text: 'follow the red M signs on B1. all looks the same? send a pic 📸' },
  },
  photoNone: 'hmm it didn\'t come through 😅 where are you?',
  // {lm} = the landmark in the photo ("Megane Square", "the Central Gate", "the escalators"); {esc} = where the escalator
  // she means is from where you stand ("right ahead", "behind you", "to your left"…)
  spot: {
    platform: 'omg that\'s the Nankai platforms 🚃 the Central Gate is {gate}, then down to 2F 👇',
    nankai: 'that\'s Nankai Namba, by {lm}! go down to 2F 👇 and follow the Namba Parks signs',
    nankai2: 'that\'s Nankai Namba 2F, by {lm}! follow the Namba Parks signs 👉',
    nankaiLow: 'that\'s the Nankai station hall, by {lm}! go up to 2F 👆 and follow the Namba Parks signs',
    city2: { cafe: 'omg that\'s Namba CITY 2F, by {lm}! the café\'s one floor down 👇 escalator {esc}', dk: 'that\'s CITY 2F, by {lm}! follow the Namba Parks signs to the far end 👉' },
    city1: { cafe: 'that\'s CITY 1F, by {lm}! you\'re on the right floor, the café\'s by the big escalators ☕', dk: 'that\'s CITY 1F, by {lm}! go up to 2F 👆 (escalator {esc}) and head south to Parks' },
    cityB1: { cafe: 'lol that\'s CITY B1, by {lm} 😂 one floor too low, the café\'s on 1F 👆 escalator {esc}', dk: 'that\'s CITY B1, by {lm} 😂 way too low, go up to 2F 👆 and head south to Parks' },
    walk: 'that\'s NAMBAWALK, by {lm} 😂 you\'re underground! go up into Namba CITY 👆',
    street: 'that\'s outside on Midosuji! come back inside to Namba CITY 👉',
    canyon: 'that\'s the Parks canyon!! 🌿 so pretty right? go up the garden stairs, I\'m on 6F',
    parks: 'that\'s Namba Parks, by {lm}! 🌿 keep going up, I\'m on 6F 👆',
    parksHigh: 'omg you\'re close!! that\'s by {lm}, Daikichi\'s on 6F, the one with the noren 👋',
    other: 'hmm is that by {lm}? 😅 head for Namba CITY 2F and follow the signs to Parks',
    otherCafe: 'hmm is that by {lm}? 😅 head for Namba CITY 1F, the café\'s by the big escalators ☕',   // v22: the latte leg points at the café, not Parks
    ramp: 'lol that\'s an escalator 😂 send me another one when you get off',
  },
  spotShop: 'oh, {shop}! ',      // v36: in front of the canyon / street answers, which name no shop themselves
  // v11 (lead): she reads what is IN the photo — a wall, the floor or a plain corridor tells her nothing
  photoBlur: { id: 'photo_again', text: 'hmm that could be anywhere 😅 send one with a sign or a shop in it?',
    replies: [{ id: 'photo', text: '📸 Send another', photo: true }, { id: 'fine', text: 'I\'m good 👍' }] },
  photoGiveUp: 'lol ok I\'ll stop playing detective 😂 shout if you\'re stuck',
  // v23: the mission arc never leaves a photo without an answer. A floor / ceiling / failed shot: say what to aim at, offer another go
  // (no cap, no "I give up"). A shot with nothing readable in it (a plain wall or corridor): `head`, then the zone-level step from AYA.steps
  // as its own text, so the step is the LAST bubble (the phone's thread shows only the newest bubble and a sliver of the one above it)
  photoRetry: {
    floor: 'that\'s the floor 😂 point it at a sign or a shop',
    ceiling: 'that\'s the ceiling 😂 point it at a sign or a shop',
    nocapture: 'hmm that didn\'t come through 😅 try again, aim at a sign or a shop',
  },
  photoCoarse: { head: 'no sign in that one 😅 aim at a sign or a shop name next time 📸' },
  // v23 (stall ladder): Aya cannot see you. Her story: she looks at the friend-location dot, which indoors is good to the BUILDING and
  // not the floor, so every step names the zone and covers the floors ("up on 3F? ..."). `at` finishes "your dot's ..."; `go` is the step
  // (checked against the nav routes: Nankai 3F gates > escalators down to 2F > Nankai 2F walks straight into Namba CITY 2F > the Parks
  // bridge on 2F > Parks 2F hall > Parks escalators 2F>3F>4F>5F>6F; the café is on Namba CITY 1F at the foot of the big escalators
  // between CITY 2F and 1F; Nankai 1F walks straight into CITY 1F; NAMBAWALK (B1) reaches CITY through Takashimaya B1 and the underground
  // passage, and reaches the street by the Midosuji stairs; the Nankai gates are only reached up the Nankai escalators 1F>2F>3F).
  // Words match Maps (mapsteps.js): Central Gate, Namba CITY, Namba Parks, the Parks bridge, Nankai Line, escalator.
  // `go` is ONE short text (60 characters at most; v25: or a list of them, one per rung): it is its own bubble (after the lead-in), and the phone's thread shows only about
  // 3.5 lines of ~22 characters above the pinned place card, so a bubble over ~70 characters is clipped at the top
  steps: {
    dk: {
      nankai: { at: 'around Nankai station', go: 'out the Central Gate, down to 2F, then the Namba Parks signs' },
      nankaiOut: { at: 'around Nankai station', go: 'down to 2F, then follow the Namba Parks signs' },      // v36: past the Central Gate
      city: { at: 'around Namba CITY', go: 'get to 2F, follow the Namba Parks signs. Parks is past CITY' },
      city2: { at: 'in Namba CITY, 2F', go: 'right floor! follow the Namba Parks signs to the far end' },      // v36: on 2F already
      walk: { at: 'down in NAMBAWALK', go: 'too low 😂 up into Namba CITY, to 2F, follow the Parks signs' },
      street: { at: 'out on the street', go: 'go inside via Nankai station into CITY, then up to 2F' },
      parks: { at: 'at Namba Parks', go: 'so close!! escalators to 6F, the noren with 天 on it' },
      other: { at: 'somewhere in the complex', go: 'head for Namba CITY 2F, follow the Namba Parks signs' },
    },
    // v25 (leg 2 = the stand in the Parks canyon, then the Midosuji line). Zone keys come from story.js _zoneKey: nankai · city2 / city1 / cityB1 (CITY by floor;
    // cityB1n = the north plaza at the end of the B1 corridor) · parks · canyon · walk (NAMBAWALK, Takashimaya's far side) · link (the passage west of CITY B1)
    // · linkN (the passage's north arm, towards Takashimaya) · mid (the Midosuji concourse and platforms) · sen (Sennichimae line) · street · other.
    // A zone with no entry falls back through AYA.zoneAlias, then `other`. `go` may be a list: the stall ladder walks down it (rung 1, 2, 3 ...), so a
    // player who is stuck in the same place hears a different, more specific step each time (B1 is where people get lost). {cafe} = the stand's name.
    cafe: {
      nankai: { at: 'around Nankai station', go: 'down to 2F, Namba CITY, the Parks bridge, then the canyon ☕' },
      city2: { at: 'in Namba CITY, 2F', go: 'keep going to the Parks bridge, the canyon is right there ☕' },
      city1: { at: 'on CITY 1F', go: 'up to 2F (big escalators), then on to the Parks bridge ☕' },
      cityB1: { at: 'down on CITY B1', go: 'too low, up to 2F, then on to the Parks bridge ☕' },
      parks: { at: 'inside Namba Parks', go: 'escalators down to 2F, then out into the canyon ☕' },
      parks2: { at: 'on Parks 2F', go: 'right floor, out into the canyon, the open-air bit ☕' },
      canyon: { at: 'in the canyon', go: 'you\'re here!! look for the {cafe} stand ☕' },
      walk: { at: 'down in NAMBAWALK', go: 'too low, up into Namba CITY, to 2F, then Parks ☕' },
      link: { at: 'in the B1 passages', go: 'too low, east to Namba CITY, up to 2F, then Parks ☕' },
      mid: { at: 'at the Midosuji station', go: 'wrong way, Namba CITY, up to 2F, the Parks bridge ☕' },
      street: { at: 'out on the street', go: 'come inside, Namba CITY 2F, then the Parks bridge ☕' },
      other: { at: 'somewhere in the complex', go: 'head for Namba CITY 2F, then the Parks bridge ☕' },
    },
    gates: {
      nankai: { at: 'around Nankai station', go: ['wrong line, the red one: Namba CITY, down to B1 🚇', 'down to 2F, Namba CITY, then escalators down to B1 🚇'] },
      city2: { at: 'in Namba CITY, 2F', go: ['big escalators down to 1F, then again down to B1 🚇', 'find the escalators down, 1F then B1, red M signs 🚇'] },
      city1: { at: 'on CITY 1F', go: ['the escalators down to B1, then the red M signs 🚇', 'down to B1 and follow the red M 🚇'] },
      cityB1: { at: 'down on CITY B1', go: ['right floor, follow the red M signs, it\'s a long walk 🚇', 'keep going to the end of this corridor, then the red M 🚇', 'the red M signs, to the far end of CITY B1 🚇'] },
      cityB1n: { at: 'at the end of CITY B1', go: ['now the long passage west, red M signs all the way 🚇', 'west! the passage with the red M signs 🚇', 'the wide passage west, it ends at the red line 🚇'] },
      link: { at: 'in the B1 passage', go: ['keep going west, the red line gates are at the end 🚇', 'nearly there, the ticket gates with the red colour 🚇', 'straight on west, then the red line ticket gates 🚇'] },
      linkN: { at: 'in the passage by Takashimaya', go: ['too far north, back south, then west to the red M 🚇', 'back south, the red line station is the other way 🚇'] },
      mid: { at: 'at the Midosuji station', go: ['the ticket gates with the red line colour, tap in 🚇', 'look for the red M ticket gates, tap in there 🚇'] },
      walk: { at: 'down in NAMBAWALK', go: ['west to the end of NAMBAWALK, the red M gates are there 🚇', 'wrong end, west, the long way, to the red line 🚇'] },
      sen: { at: 'at the Sennichimae line', go: ['wrong colour, west along NAMBAWALK, the red M gates 🚇', 'the pink line is not ours, west to the red M 🚇'] },
      parks2: { at: 'on Parks 2F', go: ['back over the Parks bridge, into CITY, then down to B1 🚇', 'the bridge back to CITY, then escalators down 🚇'] },
      parks: { at: 'at Namba Parks', go: ['wrong way!! down to 2F, over the bridge, then down to B1 🚇', 'down to 2F, the bridge, Namba CITY, then B1 🚇'] },
      canyon: { at: 'in the canyon', go: ['back to the Parks bridge, into CITY, then down to B1 🚇', 'out of the canyon, over the bridge, then down 🚇'] },
      street: { at: 'out on the street', go: ['the red M sign, stairs down to B1, Midosuji line 🚇', 'find the stairs down, the red M station sign 🚇'] },
      other: { at: 'somewhere in the complex', go: ['down to B1, follow the red M signs, Midosuji line 🚇', 'B1! the red M signs, the Midosuji line 🚇'] },
    },
    // v26: tapped in, not aboard yet. midPaid = the concourse inside the gates · plat2 / plat1 = the island platform, on the Track 2 / the Track 1 side
    plat: {
      midPaid: { at: 'inside the gates', go: ['escalator down to B2, then Track 2 🚇', 'down one more floor, B2, Track 2, for Shin-Osaka 🚇'] },
      plat2: { at: 'on Track 2', go: ['right spot!! doors open, you step in, that\'s it 🚇', 'wait at a door and just walk in when it opens 🚇'] },
      plat1: { at: 'on the Track 1 side', go: ['turn around, the other side of the platform is Track 2 🚇', 'Track 1 is Tennoji. Track 2 is behind you 🚇'] },
      mid: { at: 'outside the gates again', go: ['tap back in at the red gates, then down to Track 2 🚇', 'red gates, in, escalator down, Track 2 🚇'] },
      other: { at: 'out of the station', go: ['back to the red M gates on B1, then down to Track 2 🚇', 'B1, the red M gates, then B2, Track 2 🚇'] },
    },
  },
  // v25: a zone key with no steps / spot entry of its own reads as its parent (the dk table and the old arc only know the v22 keys)
  gateLm: { midosuji: 'the Midosuji gates' },      // v25: a gate in a photo: how she names it ({lm}); any other gate is 'the <name>'
  zoneAlias: { parks2: 'parks', city2: 'city', city1: 'city', cityB1: 'city', cityB1n: 'cityB1', canyon: 'parks', link: 'walk', linkN: 'link', mid: 'walk', sen: 'walk' },
  // v23: the lead-ins of an outright rescue, in rotation ({at} = steps[..].at). Every third rescue ends with `floorGuide`.
  rescueLead: ['your dot: {at} 📍', 'ok your dot: {at} 📍', 'checking… your dot: {at} 📍', 'your dot again: {at} 📍'],
  floorGuide: 'or find a floor guide board 🗺️',
  // v23: appended (as a second text) to the seats-gone and, when you are stuck right then, to the 2-minute warnings
  stepLead: 'your dot: {at} 📍',
  // v11 (item 2): light engagement in long quiet stretches while you walk (≤ 1 per DEMO.engageGap, never over a
  // question, never stacking). Before Lodestone, then after it. Each line once.
  engageBefore: ['omg the tempura smell from here 🤤', 'the line just moved!! 🍤', 'the guy in front of me ordered for 6 people 😭'],
  okAsk: { id: 'ok', text: 'you ok? 😊', replies: [{ id: 'ok', text: 'All good 👍' }, { id: 'lost', text: 'I\'m lost 😭', lost: true }] },
  okAck: 'yay 😌',
  okLostEarly: 'lol it\'s Namba, everyone\'s lost 😂 try my link in Maps, and send me a pic 📸 if it gets bad',
  engageAfter: ['omg the tempura smell from here 🤤', 'the chef just flipped a prawn into the air 😳', 'a kid next to me is eating a whole melon pan 😂', 'I\'m reading the menu like it\'s a novel 📖 the anago one 🤤', 'they have sweet potato tempura on the seasonal menu 🍠 we\'re getting it', 'ok I\'m officially starving 😭', 'the staff just brought out fresh shiso leaves 🌿 fancy', 'the old lady behind me just gave me a candy 🍬 Osaka people are the best', 'the guy at the counter got a whole anago and I\'m so jealous 😭', 'they just sold out of kisu 😱 hurry lol', 'ok it\'s almost our turn 👀', 'the couple in front just got seated!! we\'re next 😍'],   // ("did it install? 😌" already asks about the app)
  // the player's own texts (no chips: they come from what you do)
  mineCoffee: 'got your latte! ☕ on my way',
  mineOtherCoffee: 'got you a latte from {name} ☕',
  // v2's nudges: the first now asks (sent when the player stalls, is on a wrong floor or wanders, not on a timer);
  // the second is her answer to "On my way!"
  where: { id: 'where', text: 'Where are you?? The line is moving. It\'s 6F, Parks, the one with the big green terraces',
    replies: [{ id: 'lost', text: 'I\'m lost 😭', lost: true }, { id: 'omw', text: 'On my way!' }] },
  whereAck: { omw: 'ok!! 🙏 pic if you get stuck 📸', almost: 'yesss 🙏 pic if it gets confusing 📸' },
  whereAckEarly: { omw: 'ok!! 🙏 shout if you get stuck', almost: 'yesss 🙏 shout if it gets confusing' },      // v36: the same before she has introduced the 📸 (leg 1, before Namba CITY)
  // v4: the coffee errand ({cafe} = the café's name, read at runtime). Sent right after "meet"; the café is
  // suggested ("Aya's pick") in both apps' destination lists.
  coffee: { id: 'coffee', text: 'oh!! can you bring me an iced latte from {cafe}? Namba CITY 1F, it\'s on your way 🙏 the queue here is forever' },
  otherPick: 'ooh, {name} first? 😂 I\'ll wait…',
  skipCoffeePick: 'straight to the tempura? respect 😂 …my latte though 🥲',
  gotCoffee: 'omg you\'re an angel 😭☕ ok NOW come: Daikichi, Parks 6F',   // v11: answers YOUR text (AYA.mineCoffee)
  gotOtherCoffee: 'that\'s not {cafe}… but I\'ll allow it 😌 now come: Parks 6F',
  noCoffee: 'no latte? 🥲 fine. FINE. the tempura is worth it',
  // v22: the old arc (?lodestone) keeps its old words for the lines that sent you to your phone
  classic: {
    meetLost: 'lol it\'s Namba, everyone\'s lost 😂 tap my link, Maps will get you close',
    okLostEarly: 'lol it\'s Namba, everyone\'s lost 😂 try my link in Maps, I\'ll send you something better if it gets bad',
    whereAck: { omw: 'Ask your phone! That\'s what it\'s for 😅', almost: 'yesss 🙏 ask your phone if it gets confusing' },
  },
  // v22: the mission. {seats} / {train} = the two limits in whole minutes (computed from DEMO), {cafe} = the café's name
  mission: {
    seats: 'they\'re holding our two counter seats for {seats} min ⏱️ after that they give them away',
    shinkansen: 'and we have Shinkansen seats from Shin-Osaka 🚅 so no sightseeing',
    teach: 'if you get lost send me a pic of whatever\'s near you 📸 I know this place',
    seatsWarn: '2 minutes on those seats 😬 where are you??',
    seatsLost: '…they gave our seats away 😭 ok. standing bar. just GET here',
    // leg 2 (after the lunch beat)
    cantMove: 'ok I can\'t move 😵 but our Shinkansen leaves in {train} min ⏱️',
    coffee: { id: 'coffee', text: 'I\'ll go ahead. you: two iced coffees from {cafe}, in the canyon, outside on 2F ☕ only if you can still make the train',
      replies: [{ id: 'yes', text: 'On it ☕' }, { id: 'no', text: 'Straight to the train 🚇' }] },
    coffeeYes: 'yesss. don\'t get lost 😌',
    coffeeNo: 'smart. see you at the red line',
    gates: 'Midosuji line, Track 2. red gates on B1, tap in, then down to B2 🚇',
    through: 'you\'re through!! down to B2, Track 2, for Shin-Osaka. GO 🚇',      // v26: the first tap at a Midosuji gate
    track1: 'other side!! Track 2 😭',      // v26: she says it once, whatever you try at Track 1
    missed: ['ahh that was ours 😭 next one\'s coming, stay on Track 2', 'another one gone 😬 the next one, just walk in', 'ok THIS one. doors open, you walk in 🚇'],      // v26: a Track 2 train left while you stood on the platform
    aboard: 'We made it! Shin-Osaka, then the Shinkansen.',      // v26: said in the car, as it pulls out
    mine: 'got the coffees ☕ heading to the red line',
    gotCoffee: 'you legend ☕☕ now MOVE',
    trainWarn: '2 min left. red line, Track 2, RUN 🏃',
    made: 'WE MADE IT 😭🎉 Shinkansen, here we come',
    madeCoffee: 'WE MADE IT 😭🎉 and you brought coffee!! best friend ever',
    trainLost: 'the Shinkansen left 😑 …I waited. you owe me SO much tempura',
    // v25: a Nankai gate tap in leg 2 does not end the run; she says this once
    wrongLine: 'wrong line 😂 we want the red one, Midosuji, down on B1',
  },
  // v25: her photo answers in leg 2. {lm} / {esc} / {gate} as in spot; {cafe} = the stand's name. Keys as in steps (a missing one reads as its AYA.zoneAlias
  // parent, then `other`). spotCafe = the coffee is still wanted (the stand in the canyon); spotGates = the Midosuji gates (v22-v24: the Nankai gates)
  spotCafe: {
    platform: 'that\'s the Nankai platforms! down to 2F, Namba CITY, the Parks bridge ☕',
    nankai: 'that\'s Nankai Namba, by {lm}! down to 2F, then Namba CITY and the Parks bridge ☕',
    city2: 'that\'s Namba CITY 2F, by {lm}! keep going to the Parks bridge, then the canyon ☕',
    city1: 'that\'s CITY 1F, by {lm}! go up to 2F 👆 (escalator {esc}), then on to the Parks bridge',
    cityB1: 'that\'s CITY B1, by {lm}, way too low! up to 2F (escalator {esc}), then the Parks bridge',
    walk: 'that\'s NAMBAWALK, by {lm}! you\'re underground, up into Namba CITY, 2F, then Parks ☕',
    street: 'that\'s outside on Midosuji! come back inside to Namba CITY, 2F, then Parks ☕',
    canyon: 'that\'s the Parks canyon!! 🌿 look for the {cafe} stand, it\'s outside on 2F',
    parks2: 'that\'s Parks 2F, by {lm}! right floor, out into the canyon, the open-air bit ☕',
    parks: 'that\'s Namba Parks, by {lm}! escalators down to 2F, then out into the canyon ☕',
    other: 'hmm is that by {lm}? 😅 head for Namba CITY 2F, then the Parks bridge',
  },
  spotGates: {
    platform: 'that\'s the Nankai platforms! wrong line, the red one is down on B1, Namba CITY first 🚇',
    nankai: 'that\'s Nankai Namba, by {lm}! wrong line, we want the red one: Namba CITY, down to B1 🚇',
    city2: 'that\'s Namba CITY 2F, by {lm}! big escalators down to 1F ({esc}), then again to B1 🚇',
    city1: 'that\'s CITY 1F, by {lm}! escalators down to B1 ({esc}), then follow the red M signs 🚇',
    cityB1: 'that\'s CITY B1, by {lm}! right floor, follow the red M signs, it\'s a long way 🚇',
    cityB1n: 'that\'s the end of CITY B1, by {lm}! now the long passage west, red M signs 🚇',
    link: 'that\'s the B1 passage, by {lm}! keep going west, the red line gates are at the end 🚇',
    linkN: 'that\'s the Takashimaya side, by {lm}, too far north! back south, then west 🚇',
    mid: 'that\'s the Midosuji station, by {lm}!! the ticket gates are right there, tap in 🚇',
    walk: 'that\'s NAMBAWALK, by {lm}! west to the end, the red line gates are there 🚇',
    sen: 'that\'s the Sennichimae line, by {lm}, wrong colour! west along NAMBAWALK, red M 🚇',
    street: 'that\'s outside on Midosuji! find the red M stairs down to B1 🚇',
    canyon: 'that\'s the Parks canyon, wrong way! back over the bridge, into CITY, then down to B1 🚇',
    parks2: 'that\'s Parks 2F, by {lm}! back over the bridge into CITY, then down to B1 🚇',
    parks: 'that\'s Namba Parks, by {lm}! wrong way, down to 2F, over the bridge, then B1 🚇',
    other: 'hmm is that by {lm}? 😅 head for Namba CITY, down to B1, follow the red M signs',
  },
  // v26: tapped in: the photo answers point at Track 2
  spotPlat: {
    midPaid: 'you\'re inside the gates!! escalator down to B2, then Track 2 🚇',
    plat2: 'that\'s Track 2, that\'s the one!! walk in when the doors open 🚇',
    plat1: 'that\'s the Track 1 side! turn around, Track 2 is across the platform 🚇',
    other: 'hmm you left the station? 😅 back to the red M gates, B1, then down to Track 2',
  },
  // v22: Aya's offer to look at a photo (replaces the Lodestone offer); chips = the existing photo chip + "I'm good"
  help: {
    lost: 'you\'re lost aren\'t you 😂 send me a pic of a sign or a shop 📸',      // v23: was "...I\'ll tell you where you are" (4 lines: clipped in the thread)
    floors: 'the floors in CITY are a maze 😵 send me a pic of what\'s near you 📸',
    parks: 'almost! Parks is a canyon of terraces 😅 pic of where you are? 📸',
    behind: 'you\'re taking ages 😅 want me to look? send a pic 📸',
  },
  snap: '📸 Send Aya a pic',
  // v15: the first text after a crash resume (the phone "restarted": its message history is gone, so she re-sends the place)
  resume: { plat: 'ugh my messages glitched 😅 you\'re through the gates: B2, Track 2!!', leg2: 'ugh my messages glitched 😅 Midosuji line: red gates on B1, then Track 2!!', leg2cafe: 'ugh my messages glitched 😅 iced coffees from {cafe} if you can make it, then the Midosuji line, Track 2', dk: 'ugh my messages glitched 😅 anyway, still here: Daikichi, Parks 6F 🍤', cafe: 'ugh my messages glitched 😅 still want that latte from {cafe} pls 🥺' },
};
// v4: what the player asks for at the errand café (overrides the café's own drink)
export const ERRAND_DRINK = { say: 'iced latte', label: 'iced latte', ja: 'アイスラテ', price: 520, icon: '🥤', who: 'Barista', line: 'One iced latte, please. To go!' };
// v22: leg 2's drink (the café is the same)
export const ERRAND_DRINK_V22 = Object.assign({}, ERRAND_DRINK, { say: 'iced coffee', label: 'iced coffee', ja: 'アイスコーヒー', line: 'One iced coffee, please. To go!' });

export const UPGRADE = {
  offer: 'you\'re lost aren\'t you 😂 install Lodestone, it actually works indoors',
  offerLost: 'lol I knew it 😂 install Lodestone, it actually works indoors',                // v9 critic: answers "I'm lost 😭"
  offerEarly: 'still lost? 😂 ok install Lodestone, it actually works indoors',              // v9 critic: after "Which way??"
  offerSilent: 'hellooo?? 👀 ok just install this, it actually works indoors',          // v9: Where went unanswered
  offerSilentShort: 'ok just install this 😅 it actually works indoors',                  // ...right after her nudge
  offerFine: 'trust me, get Lodestone before you hit Parks 😅 it actually works indoors',   // v9: fine, not in Parks yet
  offerFloors: 'heads up: Maps never knows floors in these malls 😅 use this, it does →',   // v11: no location knowledge
  offerParks: 'you must be near Parks by now? it\'s a maze in there, even I got lost 😅 use this →',   // v11: no location knowledge
  offerBehind: 'ok you\'re taking forever 😂 get this, it actually works indoors',           // v10: behind, unanswered
  offerPhoto: 'and honestly? get this, it actually works indoors 😌 →',   // v11: after she read your photo in a check-in
  offerBehindReply: 'lol ok but it\'s been a while 😂 get this, it actually works indoors',   // v11: no location knowledge
  offerAhead: 'Parks is a maze 😅 get Lodestone, it actually works indoors',   // v11: no location knowledge
  offerResume: 'your phone restarted? 😅 here\'s Lodestone again →',   // v15: crash resume, Lodestone had been offered or installed
  ready: 'did it install? 😌 I\'m on 6F, 3rd in line',   // v11: no location knowledge
  ready2: 'did it install? 😌 still 2nd in line, hurry 🍤',   // v11: no location knowledge
  readyCoffee: 'did it install? 😌 it even knows which floor my latte is on',   // v11: no location knowledge
};

// v3: the in-game tutorial hints (one small line at a time, never a modal). {k:X} renders a key cap.
export const TUTORIAL = {
  // (desktop: look, move and raise are drawn on the coach card, js/ui/deskcoach.js; these lines are its fallback)
  look: 'Move the mouse to look around',
  move: '{k:W}{k:A}{k:S}{k:D} to walk · tap {k:Shift} to run',
  raise: '{k:Q} Raise your phone: it buzzed',
  raiseHold: '{k:Q} or hold right-click: your phone buzzed',
  reply: '{k:1} {k:2} Answer Aya, or click a reply',
  replyDown: '{k:Q} Answer Aya: she asked you something',
  maps: '{k:Tab} Open <b>Maps</b>, or click it in the dock',
  mapsDown: '{k:Q} then open <b>Maps</b>',
  // v4: choose where to go (validated by 'nav:destination'; any pick counts)
  pick: '{k:1} Go to <b>Aya\'s pick</b>, or click any place',
  pickGo: '{k:Enter} Get directions, or click another place',      // Maps shows a place: its button is Enter
  pickDown: '{k:Q} Open <b>Maps</b> and pick where to go',
  pick2: 'Next stop: pick <b>Tempura Daikichi</b> — Aya\'s pick, top of the list',
  pick2Down: '{k:Q} — pick your next stop',
  pick2Route: '{k:1} Next stop: <b>Tempura Daikichi</b> ({k:X} ends this route)',
  pick2RouteLs: '{k:1} Next stop: <b>Tempura Daikichi</b> ({k:X} ends this route)',
  // v5: on Messages, Aya's place link opens the map on that place
  pickMsg: '{k:Enter} Open Aya\'s link, or click the card',
  order: '{k:E} Order at the counter: walk up to it',
  interact: '{k:E} interacts — machines, doors, café counters',
  interactHere: '{k:E} — try it',
  // v6 (item 2): the Nankai gate teaches E — tap your IC card; walk in without tapping and the flaps stop you
  gate: '{k:E} Tap your IC card: walk up to a gate lane',
  gateHere: '{k:E} uses what is in front of you — gates, counters, machines',   // v23 final: no longer repeats the gate prompt above it
  gateBlocked: '{k:E} Tap your IC card first',
  install: 'Aya sent a link — {k:Q}, then {k:Enter} or click <b>Lodestone</b>',
  installUp: '{k:Enter} or click <b>Lodestone</b> in Aya\'s message',
};

// Queue banter as the route shortens (remaining metres → text), once each.
export const QUEUE_LINES = [
  [230, 'I\'m 2nd in line!! 🍤'],      // v36: was 170: mid Namba CITY, between the 📸 and the "which way up" question
  [45, 'I\'m right by the door btw, look for the noren with 天 on it 👋'],   // v11 critic: no guess at all (an always-right "you must be close" read as uncanny)
];
// Lodestone routes up through the Namba Parks canyon; Aya texts once, as you reach the bridge.
// v5: the canyon is the natural way UP now (canyon floor → garden stairs → the glass bridge into Parks 3F), not a detour
export const CANYON_TEXT = 'when you get into Parks, take the canyon way up 🌿 out into the garden, up the stairs, then across the glass bridge. trust me';

export const ARRIVAL = {
  aya: { ja: 'こっちこっち！', en: 'Over here! You made it 😆' },
  text: 'THERE you are 🥹 I saved us the two seats at the counter',
  // v4: with / without her iced latte
  textCoffee: 'THERE you are 🥹 and you brought my latte?? best friend ever. I saved us the two seats at the counter',
  // v22: the lunch beat without the seats (with them: text above)
  textStanding: 'THERE you are 😮‍💨 standing bar it is. the tempura\'s still hot',
  thanks: { ja: 'ありがとう〜！', en: 'Thank youuu! 🥤' },
  tease: '…wait. where\'s my latte 😑 kidding. (not kidding)',
  teaseDeclined: 'next latte\'s on you though 😌',          // v9 critic: you said "Not today", and she knows it
  sub: { en: 'Tempura Daikichi · 天ぷら 大吉', ja: 'なんばパークス 6F' },
};

export const ENDCARD = {
  kicker: 'Tempura Daikichi · Namba Parks 6F · 天ぷら 大吉',
  kickerMission: 'Tempura Daikichi → Midosuji Line · 天ぷら 大吉 → 御堂筋線',      // v25: the race card (v26: the run ends aboard a Midosuji train)
  line: 'Indoor spaces shouldn\'t run on guesswork.',
  note: 'Built by Zack Niv — a love letter to Namba and to getting lost in Japan.',
  contact: '',                       // none yet: the end card hides the line when this is empty
  // v6 (item 8): ways to reach Zack — open in a new tab (rel=noopener noreferrer)
  // v21 (public launch): the two cards are the agent and LinkedIn (it was the agent and a calendar). A card with no url is not shown.
  invite: 'I\'d love to hear what you think.',
  agent: { label: 'Chat with Mate', sub: 'my agentic buddy', url: 'https://zacks-mate.vercel.app/mate' },
  linkedin: { label: 'Connect on LinkedIn', url: 'https://www.linkedin.com/in/tsach-niv/' },
};

// v22: the public score service (js/game/scores.js). Empty = no scoreboard: the finish card shows a friendly line and everything else works.
export const SCORES = { url: 'https://namba-scores-zacks.vercel.app' };

// Shop lines ---------------------------------------------------------------
export const BARISTA = {
  coffee_great: [
    { ja: 'いらっしゃいませ。今日はエチオピアがおすすめです。', en: 'Welcome. The Ethiopian is lovely today.' },
    { ja: 'お待たせしました。熱いので気をつけて。', en: 'Here you go. Careful, it\'s hot.' },
  ],
  coffee_kissa: [
    { ja: 'いらっしゃい。お好きな席どうぞ。', en: 'Come in. Sit anywhere you like.' },
    { ja: 'サイフォンなんで、ちょっと待っててね。', en: 'It\'s siphon, so give it a minute, dear.' },
  ],
  coffee_chain: [
    { ja: 'いらっしゃいませー！店内でお召し上がりですか？', en: 'Welcome! For here today?' },
    { ja: '番号でお呼びしまーす！', en: 'We\'ll call your number!' },
  ],
  cafe: [
    { ja: 'いらっしゃいませ。', en: 'Welcome.' },
    { ja: 'ごゆっくりどうぞ。', en: 'Take your time.' },
  ],
};

export const AFTERTASTE = {
  coffee_great: 'Bright, floral, a little like blueberries. Oh. Oh, that\'s the one.',
  coffee_kissa: 'Dark, round, served in a cup with a gold rim. Time has stopped in here. Perfect.',
  coffee_chain: 'It\'s… fine. You could do better.',
  cafe: 'Pretty decent. But you didn\'t fly all this way for decent.',
  again: 'Another one. Your hands are starting to vibrate slightly.',
};

export const MENUS = {
  coffee_great: [
    ['本日のハンドドリップ', 'Pour-over of the day · Ethiopia Guji', 650],
    ['ケニア ニエリ', 'Kenya Nyeri, washed', 700],
    ['エスプレッソトニック', 'Espresso tonic', 680],
    ['カフェオレ', 'Café au lait', 600],
  ],
  coffee_kissa: [
    ['サイフォンブレンド', 'Siphon blend', 550],
    ['ウインナーコーヒー', 'Vienna coffee (whipped cream)', 650],
    ['クリームソーダ', 'Melon cream soda', 700],
    ['厚切りトーストセット', 'Thick toast set, with coffee', 850],
  ],
  coffee_chain: [
    ['ブレンドコーヒー S', 'Blend coffee, small', 380],
    ['カフェラテ', 'Caffè latte', 450],
    ['抹茶ラテ', 'Matcha latte', 480],
  ],
  cafe: [
    ['ドリップコーヒー', 'Drip coffee', 500],
    ['カフェラテ', 'Café latte', 580],
    ['アイスコーヒー', 'Iced coffee', 520],
  ],
  tendon: [
    ['天丼 並', 'Tendon, regular', 780],
    ['海老天丼', 'Prawn tendon', 980],
    ['上天丼 味噌汁付', 'Deluxe tendon with miso soup', 1180],
  ],
};

export const COURSE = [
  { ja: '海老', ro: 'Ebi', en: 'Tiger prawn, two of them. The batter shatters like thin glass.' },
  { ja: '鱚', ro: 'Kisu', en: 'Japanese whiting. Light as a sigh. A pinch of salt, nothing else.' },
  { ja: '南瓜', ro: 'Kabocha', en: 'Pumpkin, sweet and dense.' },
  { ja: '椎茸', ro: 'Shiitake', en: 'Stuffed with minced shrimp. The chef nods at you. You nod back.' },
  { ja: '穴子', ro: 'Anago', en: 'A whole sea eel, curling off the plate. Crisp outside, cloud inside.' },
  { ja: 'かき揚げ', ro: 'Kakiage', en: 'A nest of shrimp and onion, with rice, red miso soup and pickles.' },
];

// One-liners when peeking at other restaurants (by category)
export const PEEK = {
  ramen: 'Rich pork-bone smell. A wall of ticket buttons. Tempting… but you promised yourself tempura.',
  udon: 'Fat, glossy noodles in golden dashi. Maybe tomorrow.',
  okonomiyaki: 'The griddle hisses. Very Osaka. Not tempura, though.',
  kushikatsu: '"No double dipping" says the sign, sternly. Noted. Not today.',
  sushi: 'The chef looks up, then back at his knife. Beautiful. Expensive. Not tempura.',
  tonkatsu: 'Deep-fried, yes. Tempura, no. Close, but no.',
  curry: 'Osaka curry: sweet, dark, smells like childhood. Somebody\'s childhood.',
  izakaya: 'Lanterns, beer, a lot of loud laughing. Opens properly tonight.',
  yakiniku: 'Smoke, sizzle, a table of salarymen in paper bibs. Not lunch material for one.',
  omurice: 'Plastic food samples of perfect omelettes. They\'re hypnotic.',
  takoyaki: 'Octopus balls flipped with a pick in one flick. You watch for a while.',
  bakery: 'Melon pan, curry pan, a pastry shaped like a bear. Strong temptation.',
  sweets: 'A line of teenagers photographing a parfait. You understand.',
  conbini: 'Bright, cold, infinite onigiri. The comforting hum of a konbini.',
  closed: 'Papered windows. 改装中 — closed for renovation.',
};

export const SHOP_CLOSED = (b, opens) => `${b.ja} — 準備中. Opens at ${opens}.`;

export const ENDING = {
  title: 'You found it.',
  titleJa: '見つけた。',
  stayLine: 'Namba will still be here. It always is.',
};
