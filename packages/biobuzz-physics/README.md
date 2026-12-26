# @dsim/biobuzz-physics

DSIM's BIOBUZZ physics for another app. Give it a Zenith auto and a robot; it plays the 30 s AUTO on
DSIM's field and returns what the robot did: driven path, ramp, hopper, contacts, score.

The physics is DSIM's own `src/`, bundled as it stands. A run here equals the run DSIM makes, tick for
tick. No DOM, no network calls, no files. Works in a page, a Worker and Node 20 or newer.

`private`, and under DSIM's licence (PolyForm Noncommercial, see `LICENSE`). `NOTICE` and
`THIRD-PARTY-NOTICES.txt` have to stay with any copy.

## Build

```
npm run physics:pack     # dist/, and a tarball in out/ (both gitignored)
npm run physics:test     # build, then compare the tarball with DSIM itself (about a minute)
npm run physics:browser  # the example in Chromium; needs Playwright on the machine
```

Building needs Zenith's packages (`docs/area/autos.md`, "Vendoring").

## Use

In a Worker, which is what an editor wants. The worker file is one line:

```js
// physics.worker.js
import '@dsim/biobuzz-physics/worker';
```

```js
import { createPhysicsClient } from '@dsim/biobuzz-physics/client'; // about 1 KB, no physics

const physics = createPhysicsClient(
  () => new Worker(new URL('./physics.worker.js', import.meta.url), { type: 'module' }),
);

// after every edit; a new run cancels the one before it, which answers `aborted`
const r = await physics.runAuto({ auto: autoText, waypoints: waypointsText, robot, physics: '3d' });
if (r.ok) draw(r.value);
else if (r.error.code !== 'aborted') show(r.error.message);
```

Vite needs `worker: { format: 'es' }`, because the worker loads 3D as a separate file.

Without a Worker, or in Node:

```js
import { load, runAuto, robotFromShareFile } from '@dsim/biobuzz-physics';

const robot = await robotFromShareFile(bytes); // the .glb DSIM's robot editor exports
const r = await runAuto({ auto, robot: robot.value, seed: 1 }, { signal });
```

`runAuto` stops to let the event loop run every 12 ms (`sliceMs`), which is when it sees `signal`. Where
it stops does not change the result.

## Calls

| call | gives |
|---|---|
| `load({ physics })` | gets an engine ready early; `runAuto` does it otherwise |
| `runAuto(input, { signal, onProgress, sliceMs })` | `RunResult` |
| `robotFromShareFile(bytes)` | an imported robot from its `.glb` |
| `standardRobots()`, `standardRobot(id, { intake })` | DSIM's preset robots |
| `robotFromSpec(spec)` | a bare DSIM robot spec |
| `robotFromZenith(robotJson, { shotIntervalS })` | a DSIM robot like a Zenith `robot.json`, with its speed, acceleration and turn rate, and a launch every `shotIntervalS` when given; `notes` lists what it assumed |
| `toZenithRobot(robot)` | the `robot.json` DSIM plans that robot with |

Every call that takes input answers `{ ok: true, value }` or `{ ok: false, error: { code, message } }`
and never throws. Input is checked by DSIM's own validators and size limits. `src/types.ts` documents
every field. A `Robot` and a `RunResult` are plain data: they can be posted, cloned and stored.

Inches, seconds and radians, in DSIM's field frame, which is Zenith's: origin at the centre, +x to the
right and +y up seen from the audience.

Things to know:

- A run goes to the end of AUTO by default, so shots land and LEAVE and PARK are scored. `until: 'done'`
  stops when the routine does, as "Simulate in DSIM" does.
- The robot starts with 4 POLLEN, and a full hopper takes nothing in.
- 2D contacts are between footprints, so a ramp that is out has none of its own; in 3D it does.
- Elements are kept every 6 ticks (`elementsEvery`; 0 turns them off).

## Same result, and where it stops

One JS engine gives one result, in DSIM and here, every time. Two different engines may not: Zenith's
path follower uses `Math.sin` and the like, which engines round differently in the last digit. Between
Node 22 and Chromium 159 the example ends within 0.1 s and scores the same, and mid-drive the robot can
be a few inches further along. DSIM behaves the same way. The sim and both engines underneath do agree
to the bit (`npm run physics:browser` checks it). So compare a `digest` only with one from the same
browser, and never store one as the expected result for another.

## Content Security Policy

`script-src` needs `'wasm-unsafe-eval'` and the host's own origin, and `worker-src` has to allow the
worker file. The wasm is inside the JS files, so nothing is fetched and no file has to be copied by
hand. Without `'wasm-unsafe-eval'` a run answers with a `load` error.

## Example

`node examples/node.mjs` prints a run. `node examples/serve.mjs` serves a page that draws one under a
strict CSP; it loads the built `dist/`.
