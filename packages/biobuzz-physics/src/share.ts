/** The share file reader, a chunk of its own: most hosts never open one. */
import { readShareFile, SHARE_MAX_FILE_BYTES, shareHeaderRefusal } from '../../../src/robotImport/shareFile';
import { Refusal } from './result';
import { robotOf } from './spec';
import type { Robot } from './types';

export function readRobot(input: unknown): Robot {
  // by tag, not `instanceof`: a buffer from another realm (a frame, a Node vm) is still a buffer
  const isBuffer = Object.prototype.toString.call(input) === '[object ArrayBuffer]';
  if (!isBuffer && !ArrayBuffer.isView(input)) throw new Refusal('bad-input', 'The robot file must be an ArrayBuffer or a Uint8Array.');
  const bytes = isBuffer ? new Uint8Array(input as ArrayBuffer) : new Uint8Array((input as ArrayBufferView).buffer, (input as ArrayBufferView).byteOffset, (input as ArrayBufferView).byteLength);
  if (bytes.length > SHARE_MAX_FILE_BYTES) throw new Refusal('too-large', `The robot file is over the ${Math.round(SHARE_MAX_FILE_BYTES / 1048576)} MB limit.`);
  const early = shareHeaderRefusal(bytes.subarray(0, 64), bytes.length);
  if (early) throw new Refusal('robot', early.message);
  const r = readShareFile(bytes);
  if (!r.ok) throw new Refusal('robot', r.message);
  if (r.payload.game !== 'biobuzz') throw new Refusal('robot', 'This robot was set up for another season. Set it up for BIOBUZZ in DSIM and export it again.');
  if (!r.payload.spec.imported) throw new Refusal('robot', 'The robot file has no imported robot in it.');
  // the name the file carries is the one DSIM's editor puts on it (`ImportEditor` `addShared`)
  return robotOf({ ...r.payload.spec, name: r.payload.name.slice(0, 24) }, 'share-file');
}
