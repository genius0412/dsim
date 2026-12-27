/** Runs an auto in a worker and draws the path, the ramp and the hopper. No framework, no build. */
import { createPhysicsClient } from '../dist/client.js';

const client = createPhysicsClient(() => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
const $ = (id) => document.getElementById(id);
const auto = await (await fetch(new URL('./ramp-flower.auto.json', import.meta.url))).text();
let robot = null;
let run = null;

const field = $('field').getContext('2d');
const strip = $('strip').getContext('2d');
const HALF = 72;
const S = 720 / (2 * HALF);
const px = (x) => (x + HALF) * S;
const py = (y) => (HALF - y) * S;

function polyline(points, color, width, dash = []) {
  field.beginPath();
  points.forEach(([x, y], i) => (i ? field.lineTo(px(x), py(y)) : field.moveTo(px(x), py(y))));
  field.strokeStyle = color;
  field.lineWidth = width;
  field.setLineDash(dash);
  field.stroke();
  field.setLineDash([]);
}

/** where the ramp's far end is, in the robot's frame: straight up when stowed, on the tiles when out */
function rampOutline(r, progress) {
  const e = r.extents;
  const out = r.ramp.reachIn * progress;
  const w = r.ramp.widthIn / 2;
  return {
    front: [[e.front, w], [e.front + out, w], [e.front + out, -w], [e.front, -w]],
    back: [[-e.rear, w], [-e.rear - out, w], [-e.rear - out, -w], [-e.rear, -w]],
    left: [[w, e.left], [w, e.left + out], [-w, e.left + out], [-w, e.left]],
    right: [[w, -e.right], [w, -e.right - out], [-w, -e.right - out], [-w, -e.right]],
  }[r.ramp.edge];
}

function draw() {
  if (!run) return;
  const row = Number($('time').value);
  const p = run.poses;
  field.clearRect(0, 0, 720, 720);
  for (const leg of run.deviation.legs) {
    const points = [];
    for (let i = 0; i < leg.planned.length; i += 3) points.push([leg.planned[i], leg.planned[i + 1]]);
    polyline(points, '#8a939c', 5, [8, 6]);
  }
  polyline(Array.from({ length: row + 1 }, (_, i) => [p.x[i], p.y[i]]), '#1667c7', 2);

  const el = run.elements;
  let k = 0;
  while (k + 1 < el.rows.length && el.rows[k + 1] <= row) k++;
  el.kinds.forEach((kind, i) => {
    const [x, y] = el.xyz.subarray(3 * (k * el.ids.length + i));
    if (Number.isNaN(x)) return;
    field.beginPath();
    field.arc(px(x), py(y), 1.4 * S, 0, 7);
    field.fillStyle = { pollen: '#e0a800', 'red-nectar': '#c8323c', 'blue-nectar': '#2f5fd0' }[kind];
    field.fill();
  });

  const c = Math.cos(p.heading[row]);
  const s = Math.sin(p.heading[row]);
  const place = ([x, y]) => [p.x[row] + c * x - s * y, p.y[row] + s * x + c * y];
  const closed = (pts) => [...pts, pts[0]].map(place);
  polyline(closed(run.robot.hull), '#1c2024', 2);
  polyline([[0, 0], [run.robot.extents.front, 0]].map(place), '#1c2024', 1);
  if (run.ramp) polyline(closed(rampOutline(run.robot, run.ramp.progress[row])), '#c2570c', 3);
  for (const t of run.contacts) {
    if (t.robot !== 0 || t.startS > p.t[row] || t.endS < p.t[row]) continue;
    field.beginPath();
    field.arc(px(t.x), py(t.y), 6, 0, 7);
    field.strokeStyle = '#c8323c';
    field.lineWidth = 3;
    field.stroke();
  }

  strip.clearRect(0, 0, 420, 120);
  const X = (i) => (420 * i) / run.ticks;
  strip.fillStyle = '#e0a800';
  for (let i = 0; i <= run.ticks; i++) strip.fillRect(X(i), 116 - (45 * run.hopper.count[i]) / run.hopper.capacity, 1, (45 * run.hopper.count[i]) / run.hopper.capacity);
  if (run.ramp) {
    strip.beginPath();
    run.ramp.progress.forEach((v, i) => strip.lineTo(X(i), 54 - 45 * v));
    strip.strokeStyle = '#c2570c';
    strip.lineWidth = 2;
    strip.stroke();
  }
  strip.fillStyle = '#1c2024';
  strip.fillText('ramp', 4, 12);
  strip.fillText('hopper', 4, 72);
  strip.fillRect(X(row), 0, 1, 120);
}

async function go() {
  const physics = $('physics').value;
  $('status').textContent = 'Running';
  const t0 = performance.now();
  const r = await client.runAuto({ auto, robot, physics }, { onProgress: (p) => ($('status').textContent = `${p.t.toFixed(0)} of ${p.seconds} s`) });
  if (!r.ok) {
    if (r.error.code !== 'aborted') $('status').textContent = `${r.error.code}: ${r.error.message}`;
    return r;
  }
  run = r.value;
  const score = run.score[run.alliance];
  $('status').textContent = `${score.total} points, ${run.ticks} ticks in ${(performance.now() - t0).toFixed(0)} ms`;
  $('time').max = String(run.ticks);
  $('time').value = String(Math.round((run.end.finishedS ?? 30) * 60));
  const lines = [
    ...run.steps.map((s) => [s.startS, `step ${s.id}`]),
    ...(run.ramp?.events ?? []).map((e) => [e.t, `ramp ${e.type}`]),
    ...run.events.filter((e) => e.robot === 0).map((e) => [e.t, `${e.kind} ${e.type}: ${e.from} to ${e.to}`]),
    ...run.contacts.map((c) => [c.startS, `touches ${c.with} ${c.which}, ${c.speed.toFixed(0)} in/s`]),
    ...run.fouls.map((f) => [f.t, `${f.severity} on ${f.by}: ${f.rule}`]),
  ];
  $('log').textContent = lines.sort((a, b) => a[0] - b[0]).map(([t, text]) => `${t.toFixed(2).padStart(6)}  ${text}`).join('\n');
  draw();
  return r;
}

async function pick() {
  const [id, intake] = $('robot').value.split('+');
  const r = await client.standardRobot(id, intake ? { intake } : {});
  if (r.ok) robot = r.value;
  return go();
}

const list = await client.standardRobots();
if (list.ok) {
  for (const { id, name } of list.value) $('robot').add(new Option(`${name}, ramp`, `${id}+ramp`));
  for (const { id, name } of list.value) $('robot').add(new Option(name, id));
  $('robot').value = 'pollinator+ramp';
} else $('status').textContent = `${list.error.code}: ${list.error.message}`;
$('robot').onchange = pick;
$('physics').onchange = go;
$('run').onclick = go;
$('time').oninput = draw;
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  const r = await client.robotFromShareFile(await file.arrayBuffer());
  if (!r.ok) return void ($('status').textContent = r.error.message);
  robot = r.value;
  await go();
};
// for test/browser.cjs
window.example = { client, auto, go, robot: () => robot, run: () => run, setRobot: (r) => (robot = r) };
await pick();
document.body.dataset.ready = '1';
