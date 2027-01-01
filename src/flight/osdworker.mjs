// Wertet einzelne Bilder aus: OSD-Zellen lesen und Bewegung zum Vorbild messen. Mehrere Threads teilen sich die Arbeit.
import { parentPort, workerData } from 'node:worker_threads';
import { readCells } from './osd.mjs';
import { createMotion } from './motion.mjs';

const { w, h, fields, rect } = workerData, motion = createMotion(rect, w);
parentPort.on('message', ({ i, img, a, b, t, dt }) => parentPort.postMessage({
  i, motion: motion.match(a, b, t, dt), rough: motion.rough(img), cells: Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, readCells(img, w, h, f)])),
}));
