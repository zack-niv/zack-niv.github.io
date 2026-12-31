// Pictures of places the player cannot see from the arrival platform are fetched after the game can be played, in the order of the walk.
// Opened somewhere else (?pos=, unless ?late), everything is fetched at once.
import { params } from './params.js?v=115e509';

const NOW = params.has('pos') && !params.has('late');
export const LATE = { hall: 0, city: 1, canyon: 2, dine: 3, extra: 4 };
const waiting = []; let open = NOW, busy = 0;
function pump() {
  while (open && busy < 2 && waiting.length) {
    let k = 0; for (let i = 1; i < waiting.length; i++) if (waiting[i].at < waiting[k].at) k = i;
    const w = waiting.splice(k, 1)[0]; busy++;
    w.job().catch(() => new Promise(r => setTimeout(r, 3000)).then(w.job)).then(w.res, w.rej).finally(() => { busy--; pump(); });      // one more try: a phone on the move
  }
}
export const isLate = (place) => !NOW && place in LATE;
// the job's promise, once its turn has come
export const later = (place, job) => isLate(place) ? new Promise((res, rej) => { waiting.push({ at: LATE[place], job, res, rej }); pump(); }) : job();
export function startLate() { open = true; pump(); }
export const lateLeft = () => waiting.length + busy;
