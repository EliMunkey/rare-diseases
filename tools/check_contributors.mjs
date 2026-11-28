#!/usr/bin/env node
// THE CLAIM DOOR'S CHECKER. CONTRIBUTORS.json is {"contributors": [{"github": <login>, "handle": <login>}]}: a GitHub login
// that asked to be named on the rare diseases board. A pull request adds ONE entry for its own author and changes nothing
// else; this script says yes or no. A maintainer merges; the board names only entries on main.
//   node tools/check_contributors.mjs --head <file> [--base <file> --author <login> --changed <file listing changed paths>]
// Without --author it checks one file's shape (main). Exit 0 yes, 1 no (each reason on its own line). Node only, no network.
import { readFileSync } from 'node:fs';

// A GitHub login: letters, digits and single hyphens, not at either end, at most 39. The desk's handle is the owner's
// GitHub handle (the script asks gh for it), so the handle is the same login, case aside.
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const MAX_BYTES = 1_000_000;
const FILE = 'CONTRIBUTORS.json';

function parse(text, errors, label) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_BYTES) { errors.push(`${label}: not a file of at most ${MAX_BYTES} bytes`); return null; }
  let d; try { d = JSON.parse(text); } catch { errors.push(`${label}: not JSON`); return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d) || Object.keys(d).join() !== 'contributors' || !Array.isArray(d.contributors)) { errors.push(`${label}: must be {"contributors": [...]} and nothing else`); return null; }
  const seen = new Set();
  d.contributors.forEach((e, i) => {
    if (!e || typeof e !== 'object' || Array.isArray(e) || Object.keys(e).sort().join() !== 'github,handle') { errors.push(`${label}: entry ${i} must be {"github", "handle"} and nothing else`); return; }
    if (typeof e.github !== 'string' || !LOGIN.test(e.github)) { errors.push(`${label}: entry ${i}: github ${JSON.stringify(e.github).slice(0, 60)} is not a GitHub login`); return; }
    if (typeof e.handle !== 'string' || e.handle.toLowerCase() !== e.github.toLowerCase()) errors.push(`${label}: entry ${i}: handle ${String(e.handle).slice(0, 60)} is not the github login ${e.github}`);
    const k = e.github.toLowerCase(); if (seen.has(k)) errors.push(`${label}: entry ${i}: ${e.github} is listed already`); seen.add(k);
  });
  return d.contributors;
}

// base/head: file texts; author: the pull request author's login; changed: the paths the pull request changes.
export function check({ base = null, head, author = null, changed = null }) {
  const errors = [];
  const now = parse(head, errors, FILE);
  if (author === null) return { ok: errors.length === 0, errors };
  if (changed && (changed.length !== 1 || changed[0] !== FILE)) errors.push(`a claim changes only ${FILE} (this one changes ${changed.length} paths)`);
  const was = parse(base ?? '{"contributors": []}', [], 'main') ?? [];
  if (!now) return { ok: false, errors };
  const key = (e) => JSON.stringify([e?.github, e?.handle]);
  const kept = new Map(now.map((e) => [key(e), e]));
  for (const e of was) if (!kept.has(key(e))) errors.push(`${e.github} was removed or changed: a claim never touches another entry`);
  const old = new Set(was.map(key)); const added = now.filter((e) => !old.has(key(e)));
  if (added.length !== 1) errors.push(`a claim adds exactly one entry (this one adds ${added.length})`);
  const a = added[0];
  if (added.length === 1 && a && typeof a.github === 'string' && (typeof author !== 'string' || a.github.toLowerCase() !== author.toLowerCase())) errors.push(`github ${a.github} is not the pull request author ${author}`);
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], added: a.github };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
  const read = (p) => (p ? readFileSync(p, 'utf8') : null);
  const changed = arg('changed') ? read(arg('changed')).split('\n').map((l) => l.trim()).filter(Boolean) : null;
  const r = check({ base: read(arg('base')), head: read(arg('head')), author: arg('author'), changed });
  if (r.ok) { console.log(r.added ? `yes: ${r.added} claims their own handle` : 'yes'); process.exit(0); }
  for (const e of r.errors) console.log(`no: ${e}`); process.exit(1);
}
