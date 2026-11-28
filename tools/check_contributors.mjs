#!/usr/bin/env node
// THE CLAIM DOOR'S CHECKER. CONTRIBUTORS.json is {"contributors": [{"github", "handle", "key_sha256"[, "named": false]}]}:
// a GitHub login, its desk handle (the same login), and the sha256 of a secret only its owner holds (tools/rare.sh key
// makes it; the script sends the secret with each answer, and the board names only answers whose key matches). An
// entry with "named": false asks never to be named (no key needed). A pull request changes ONE entry, its author's own:
// adds it, edits it or removes it, and nothing else. A maintainer merges; the board reads only main.
//   node tools/check_contributors.mjs --head <file> [--base <file> --author <login> --changed <file listing changed paths>]
// Without --author it checks one file (main). Exit 0 yes, 1 no (each reason on its own line). Node only, no network.
import { readFileSync } from 'node:fs';

// A GitHub login: letters, digits and single hyphens, not at either end, at most 39.
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const KEY = /^[0-9a-f]{64}$/;
const MAX_BYTES = 1_000_000;
const FILE = 'CONTRIBUTORS.json';

// The whole document, every entry and both uniquenesses; null and the reasons when it is not.
export function parse(text, errors = [], label = FILE) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_BYTES) { errors.push(`${label}: not a file of at most ${MAX_BYTES} bytes`); return null; }
  let d; try { d = JSON.parse(text); } catch { errors.push(`${label}: not JSON`); return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d) || Object.keys(d).join() !== 'contributors' || !Array.isArray(d.contributors)) { errors.push(`${label}: must be {"contributors": [...]} and nothing else`); return null; }
  const before = errors.length; const logins = new Set(); const keys = new Set();
  d.contributors.forEach((e, i) => {
    const ks = e && typeof e === 'object' && !Array.isArray(e) ? Object.keys(e) : null;
    if (!ks || !ks.includes('github') || !ks.includes('handle') || ks.some((k) => !['github', 'handle', 'key_sha256', 'named'].includes(k))) { errors.push(`${label}: entry ${i} must be {"github", "handle", "key_sha256"} (and optionally "named": false), nothing else`); return; }
    if (typeof e.github !== 'string' || !LOGIN.test(e.github)) { errors.push(`${label}: entry ${i}: github ${JSON.stringify(e.github).slice(0, 60)} is not a GitHub login`); return; }
    if (typeof e.handle !== 'string' || e.handle.toLowerCase() !== e.github.toLowerCase()) errors.push(`${label}: entry ${i}: handle ${String(e.handle).slice(0, 60)} is not the github login ${e.github}`);
    if ('named' in e && e.named !== false) errors.push(`${label}: entry ${i}: named is only ever false`);
    if ('key_sha256' in e ? typeof e.key_sha256 !== 'string' || !KEY.test(e.key_sha256) : e.named !== false) errors.push(`${label}: entry ${i}: key_sha256 must be 64 lowercase hex (tools/rare.sh key prints it), or the entry says "named": false`);
    const k = e.github.toLowerCase(); if (logins.has(k)) errors.push(`${label}: entry ${i}: ${e.github} is listed already`); logins.add(k);
    if (typeof e.key_sha256 === 'string') { if (keys.has(e.key_sha256)) errors.push(`${label}: entry ${i}: this key_sha256 is listed already`); keys.add(e.key_sha256); }
  });
  return errors.length === before ? d.contributors : null;
}

// base/head: file texts; author: the pull request author's login; changed: the paths the pull request changes.
export function check({ base = null, head, author = null, changed = null }) {
  const errors = [];
  const now = parse(head, errors);
  if (author === null) return { ok: errors.length === 0, errors };
  if (changed && (changed.length !== 1 || changed[0] !== FILE)) errors.push(`a claim changes only ${FILE} (this one changes ${changed.length} paths)`);
  // THE BASE IS MAIN'S FILE, whole and valid (rt1, 28 Nov: an invalid base was read as empty and let a claim through). A
  // claim is never the file's first commit: CONTRIBUTORS.json comes to main from a maintainer, and a claim needs it there.
  const was = base === null ? (errors.push(`main: ${FILE} is not on main yet; a claim needs it there`), null) : parse(base, errors, 'main');
  if (!now || !was) return { ok: false, errors };
  // One entry, by login, may differ between main and the pull request (added, edited or removed), and it is the author's.
  const byLogin = (xs) => new Map(xs.map((e) => [e.github.toLowerCase(), JSON.stringify(e)]));
  const a = byLogin(was); const b = byLogin(now);
  const differ = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
  if (differ.length !== 1) errors.push(`a claim changes exactly one entry, its author's own (this one changes ${differ.length})`);
  const name = (k) => JSON.parse(b.get(k) ?? a.get(k)).github;
  for (const k of differ) if (typeof author !== 'string' || k !== author.toLowerCase()) errors.push(`${name(k)} is not the pull request author ${author}: a claim changes only its author's own entry`);
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], changed: name(differ[0]) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
  const read = (p) => { if (!p) return null; try { return readFileSync(p, 'utf8'); } catch { return null; } }; // a missing base file is refused by check()
  const changed = arg('changed') ? read(arg('changed')).split('\n').map((l) => l.trim()).filter(Boolean) : null;
  const r = check({ base: read(arg('base')), head: read(arg('head')), author: arg('author'), changed });
  if (r.ok) { console.log(r.changed ? `yes: ${r.changed} changes their own entry` : 'yes'); process.exit(0); }
  for (const e of r.errors) console.log(`no: ${e}`); process.exit(1);
}
