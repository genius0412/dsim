/**
 * Run an auto in Node and print what happened.
 *
 *   node examples/node.mjs [auto.auto.json] [2d|3d] [robot.glb]
 */
import { readFileSync } from 'node:fs';
import { load, robotFromShareFile, runAuto, standardRobot } from '../dist/index.js';

const [file = new URL('./ramp-flower.auto.json', import.meta.url), physics = '2d', glb] = process.argv.slice(2);
const must = (r) => {
  if (!r.ok) {
    console.error(`${r.error.code}: ${r.error.message}`);
    process.exit(1);
  }
  return r.value;
};

must(await load({ physics }));
const robot = must(glb ? await robotFromShareFile(readFileSync(glb)) : standardRobot('pollinator', { intake: 'ramp' }));
const t0 = performance.now();
const run = must(await runAuto({ auto: readFileSync(file, 'utf8'), robot, physics }));
const ms = performance.now() - t0;

const at = (t) => `${t.toFixed(2).padStart(6)} s `;
console.log(`${run.auto.name}, ${robot.summary.name}, ${physics}: ${run.ticks} ticks in ${ms.toFixed(0)} ms`);
console.log(`DSIM ${run.versions.commit}, sim ${run.versions.sim}.${run.versions.patch}, digest ${run.digest}\n`);
const lines = [
  ...run.steps.map((s) => [s.startS, `step ${s.id} (${(s.endS - s.startS).toFixed(2)} s)`]),
  ...(run.ramp?.events ?? []).map((e) => [e.t, `ramp ${e.type}`]),
  ...run.events.filter((e) => e.robot === 0).map((e) => [e.t, `${e.kind} ${e.type}: ${e.from} to ${e.to}`]),
  ...run.contacts.map((c) => [c.startS, `touches ${c.with} ${c.which} at ${c.x.toFixed(1)}, ${c.y.toFixed(1)}, ${c.speed.toFixed(0)} in/s`]),
  ...run.fouls.map((f) => [f.t, `${f.severity} on ${f.by}: ${f.rule}`]),
  ...run.problems.map((p) => [p.t, `${p.type} in ${p.stepId}`]),
];
for (const [t, text] of lines.sort((a, b) => a[0] - b[0])) console.log(at(t) + text);
console.log('\noff the path, worst:');
for (const l of run.deviation.legs) console.log(`  ${l.id.padEnd(12)} ${l.maxIn.toFixed(2)} in, ${((l.maxHeadingRad * 180) / Math.PI).toFixed(0)} deg, ends ${l.endIn.toFixed(2)} in off`);
const s = run.score[run.alliance];
console.log(`\n${run.alliance}: ${s.total} points (leave ${s.leave}, park ${s.parkAuto}, tips ${s.tipPts}), ${s.cellCount} in the HIVE cell, hopper ${run.hopper.end.length} of ${run.hopper.capacity}`);
console.log(`ended: ${run.end.reason}${run.end.finishedS === null ? '' : ` at ${run.end.finishedS.toFixed(2)} s`}`);
