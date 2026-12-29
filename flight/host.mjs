// Runs in its own process (flight-main.js), so the window stays responsive and a cancelled job is simply ended.
import { readFile, rename, writeFile } from 'node:fs/promises';
import { analyze } from './analyze.mjs';
import { buildState } from './state.mjs';
import { flight } from './sticks.mjs';

const STAGES = { 'OSD suchen': 'Looking for the on-screen display', 'Bilder auswerten': 'Reading the video' };
process.parentPort.on('message', async ({ data: { video, out } }) => {
  const send = m => process.parentPort.postMessage(m);
  let sent = 0;
  try {
    const a = await analyze(video, {}, (stage, value) => {
      if (value > 0 && value < 1 && Date.now() - sent < 100) return;
      sent = Date.now(); send({ stage: STAGES[stage], value });
    });
    send({ stage: 'Calculating the sticks', value: 0 });
    // A recording that broke off promises more picture than it has.
    const last = a.motion.at(-1).t;
    if (a.duration - last > 1) a.duration = last + 1 / (a.meta.fps || 25);
    await writeFile(`${out}.part`, JSON.stringify(flight(buildState(a), a.meta.offset))); await rename(`${out}.part`, out);
    send({ data: JSON.parse(await readFile(out, 'utf8')) });
  } catch (e) {
    console.error(e);
    send({ error: /No space left|ENOSPC/i.test(e.message) ? 'There is not enough free disk space.' : `This video could not be analyzed (${e.message.split('\n').at(-1).slice(0, 200)}).` });
  }
});
