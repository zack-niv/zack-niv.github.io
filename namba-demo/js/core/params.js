// URL parameters (also used by the headless test harness).
//   ?skip           skip title screen, start playing immediately
//   ?spawn=name     start at a named spawn (layout.spawns)
//   ?pos=x,z,level&yaw=deg&pitch=deg   exact camera placement
//   ?time=HH:MM     game clock start
//   ?quality=low|medium|high|ultra
//   ?nocrowd ?noaudio ?nopost   disable systems (debug)
//   ?nomusic        audio on, but no mus:* recipe (shop / mall music) is ever requested, synthesized or played (crash bisect)
//   ?nopa           audio on, but the announcer never calls speechSynthesis.speak (chimes and captions stay)
//   ?debug          show debug overlay (fps, position, level, zone)
//   ?freeze         don't advance simulation (for stable screenshots)
//   ?seed=n         random seed
//   ?look=off       the look before the launch (v34); or pick parts of the new one: ?look=scan,floor,sun
//                   scan: real stone grain in the floor / wall textures (render/textures/scan.js)
//                   floor: polished floors reflect the room (SSR), not the generic env map on top of it (needs SSR: high, ultra)
//                   people: textured MakeHuman people instead of the flat-coloured ones (assets/humans/people)
//                   sun: Namba Parks exposed for shade (the meter took every open-air cell to be in full sun), calmer outdoor colour
//   the Namba Walk slice (x 44..76, B1), in five parts that also work alone:
//                   bake: path-traced light (render/lighting/slice.js)   refl: photographed reflections   wear: scanned floor wear
//                   props: scanned goods in the shops (render/props.js)  people: textured people (npc/)
const q = new URLSearchParams(location.search);
export const params = {
  skip: q.has('skip') || q.has('test'),
  test: q.has('test'),
  spawn: q.get('spawn'),
  pos: q.get('pos') ? q.get('pos').split(',') : null,
  yaw: q.has('yaw') ? parseFloat(q.get('yaw')) * Math.PI / 180 : null,
  pitch: q.has('pitch') ? parseFloat(q.get('pitch')) * Math.PI / 180 : null,
  time: q.get('time'),
  quality: q.get('quality'),
  nocrowd: q.has('nocrowd'),
  noaudio: q.has('noaudio'),
  nopost: q.has('nopost'),
  debug: q.has('debug'),
  freeze: q.has('freeze'),
  seed: q.has('seed') ? parseInt(q.get('seed'), 10) : 20261005,
  get(k) { return q.get(k); },
  has(k) { return q.has(k); },
};
const looks = new Set((q.get('look') || 'next').split(',').filter(Boolean));      // the launch: no ?look means the new one
export const look = (name) => looks.has('next') || looks.has(name);
