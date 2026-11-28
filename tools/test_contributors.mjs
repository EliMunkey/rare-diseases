// Run: node --test tools/test_contributors.mjs      (node only, reaches no host)
// THE CLAIM DOOR: CONTRIBUTORS.json lists {github, handle, key_sha256} (and optionally "named": false). A pull request
// changes ONE entry, its author's own: adds it, edits it (a new key, an opt-out) or removes it, and nothing else;
// tools/check_contributors.mjs says yes or no, and a maintainer merges. Synthetic logins and keys only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from './check_contributors.mjs';

const K = (n) => String(n).repeat(64).slice(0, 64); // a synthetic key hash: 64 hex
const entry = ([github, key = null, more = {}]) => ({ github, handle: github, ...(key ? { key_sha256: key } : {}), ...more });
const doc = (...rows) => JSON.stringify({ contributors: rows.map(entry) }, null, 2) + '\n';
const BASE = doc(['alice-1', K(1)], ['Bob2', K(2)]);
const pr = (head, author, changed = ['CONTRIBUTORS.json'], base = BASE) => check({ base, head, author, changed });

test('1. an entry the pull request author adds for their own login, with a key hash, passes', () => {
  assert.deepEqual(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['Carol-3', K(3)]), 'carol-3'), { ok: true, errors: [], changed: 'Carol-3' });
  assert.equal(pr(doc(['alice-1', K(1)], ['Bob2', K(2)]), 'carol-3', ['CONTRIBUTORS.json'], doc(['alice-1', K(1)])).ok, false, 'adding someone else (Bob2) is refused');
  assert.equal(pr(doc(['Dan', K(4)], ['alice-1', K(1)], ['Bob2', K(2)]), 'dan').ok, true, 'order is free');
});

test('2. an entry whose github is not the author is refused', () => {
  const r = pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['mallory', K(5)]), 'carol-3');
  assert.equal(r.ok, false); assert.match(r.errors.join('\n'), /mallory is not the pull request author carol-3/);
});

test('3. the handle is the same GitHub login and a GitHub login\'s form; the key hash is 64 hex and needed unless named is false', () => {
  assert.match(pr(JSON.stringify({ contributors: [...JSON.parse(BASE).contributors, { github: 'carol-3', handle: 'someone-else', key_sha256: K(3) }] }), 'carol-3').errors.join('\n'), /handle someone-else is not the github login carol-3/);
  assert.equal(pr(JSON.stringify({ contributors: [...JSON.parse(BASE).contributors, { github: 'carol-3', handle: 'CAROL-3', key_sha256: K(3) }] }), 'carol-3').ok, true, 'case aside');
  for (const bad of ['-carol', 'carol_3', 'carol 3', 'c'.repeat(40), '', 'carol--3-']) assert.equal(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], [bad, K(3)]), bad || 'x').ok, false, JSON.stringify(bad));
  assert.match(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['carol-3']), 'carol-3').errors.join('\n'), /key_sha256/);
  assert.match(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['carol-3', 'A'.repeat(64)]), 'carol-3').errors.join('\n'), /key_sha256/);
  assert.equal(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['carol-3', null, { named: false }]), 'carol-3').ok, true, 'an opt-out needs no key');
  assert.equal(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['carol-3', K(3), { named: true }]), 'carol-3').ok, false, 'named is only ever false');
});

test('4. one entry per github and per key; nothing of anyone else changes; exactly one entry changes; only CONTRIBUTORS.json', () => {
  assert.match(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['bob2', K(3)]), 'bob2').errors.join('\n'), /bob2 is listed already/);
  assert.match(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['carol-3', K(2)]), 'carol-3').errors.join('\n'), /key_sha256 is listed already/, 'a copied key hash is refused');
  assert.match(pr(doc(['alice-1', K(1)], ['Bob2', K(9)]), 'carol-3').errors.join('\n'), /Bob2 is not the pull request author carol-3/, 'editing another entry');
  assert.match(pr(doc(['alice-1', K(1)]), 'carol-3').errors.join('\n'), /Bob2 is not the pull request author carol-3/, 'removing another entry');
  assert.match(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['carol-3', K(3)], ['dave', K(4)]), 'carol-3').errors.join('\n'), /exactly one entry/);
  assert.match(pr(BASE, 'carol-3').errors.join('\n'), /exactly one entry/);
  assert.match(pr(doc(['alice-1', K(1)], ['Bob2', K(2)], ['carol-3', K(3)]), 'carol-3', ['CONTRIBUTORS.json', 'tools/rare.sh']).errors.join('\n'), /changes only CONTRIBUTORS.json/);
});

test('5. the author may edit or remove their OWN entry, and only it', () => {
  assert.equal(pr(doc(['alice-1', K(1)], ['Bob2', K(7)]), 'bob2').ok, true, 'a new key hash');
  assert.equal(pr(doc(['alice-1', K(1)], ['Bob2', null, { named: false }]), 'Bob2').ok, true, 'an opt-out');
  assert.deepEqual(pr(doc(['alice-1', K(1)]), 'bob2'), { ok: true, errors: [], changed: 'Bob2' }, 'self-removal');
  assert.equal(pr(doc(['Bob2', K(2)]), 'bob2').ok, false, 'removing alice-1 is not bob2\'s to do');
});

test('6. the file is strict JSON of one shape: no other key, no other field, a size limit', () => {
  for (const head of ['not json', '[]', '{"contributors": {}}', '{"contributors": [], "x": 1}', doc(['alice-1', K(1)], ['Bob2', K(2), { note: 'hi' }]), 'x'.repeat(1_000_001)])
    assert.equal(pr(head, 'carol-3').ok, false, head.slice(0, 40));
});

test('7. main itself (no author): a valid file passes; the empty starting file passes; duplicates fail', () => {
  assert.equal(check({ head: BASE }).ok, true);
  assert.equal(check({ head: '{\n  "contributors": []\n}\n' }).ok, true);
  assert.equal(check({ head: doc(['a1', K(1)], ['A1', K(2)]) }).ok, false, 'a github listed twice, case aside');
  assert.equal(check({ head: doc(['a1', K(1)], ['b1', K(1)]) }).ok, false, 'a key hash listed twice');
});

test('8. the base must be a valid file on main (rt1): an invalid or missing base refuses even one valid self-claim', () => {
  const claim = doc(['Carol-3', K(3)]);
  for (const base of ['{"contributors": null}', 'not json', '{"contributors": [], "x": 1}', doc(['a1', K(1)], ['A1', K(2)])]) {
    const r = check({ base, head: claim, author: 'carol-3', changed: ['CONTRIBUTORS.json'] });
    assert.equal(r.ok, false, base.slice(0, 40)); assert.match(r.errors.join('\n'), /main: /);
  }
  const none = check({ base: null, head: claim, author: 'carol-3', changed: ['CONTRIBUTORS.json'] });
  assert.equal(none.ok, false); assert.match(none.errors.join('\n'), /not on main/);
});
