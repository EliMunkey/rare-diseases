// Run: node --test tools/test_contributors.mjs      (node only, reaches no host)
// THE CLAIM DOOR: CONTRIBUTORS.json lists {github, handle}. A pull request adds ONE entry, its github equal to the pull
// request's author and its handle that same GitHub login (the desk handle is the owner's GitHub handle), changing nothing
// else; tools/check_contributors.mjs says yes or no, and a maintainer merges. Synthetic logins only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from './check_contributors.mjs';

const doc = (...rows) => JSON.stringify({ contributors: rows.map(([github, handle]) => ({ github, handle: handle ?? github })) }, null, 2) + '\n';
const BASE = doc(['alice-1'], ['Bob2']);
const pr = (head, author, changed = ['CONTRIBUTORS.json'], base = BASE) => check({ base, head, author, changed });

test('1. an entry the pull request author adds for their own login passes', () => {
  assert.deepEqual(pr(doc(['alice-1'], ['Bob2'], ['Carol-3']), 'carol-3'), { ok: true, errors: [], added: 'Carol-3' });
  assert.equal(pr(doc(['alice-1'], ['Bob2']), 'carol-3', ['CONTRIBUTORS.json'], doc(['alice-1'])).ok, false, 'adding someone else (Bob2) is refused');
  assert.equal(pr(doc(['Dan'], ['alice-1'], ['Bob2']), 'dan').ok, true, 'order is free');
});

test('2. an entry whose github is not the author is refused', () => {
  const r = pr(doc(['alice-1'], ['Bob2'], ['mallory']), 'carol-3');
  assert.equal(r.ok, false); assert.match(r.errors.join('\n'), /github mallory is not the pull request author carol-3/);
});

test('3. the handle is the same GitHub login and matches the desk handle form', () => {
  assert.match(pr(doc(['alice-1'], ['Bob2'], ['carol-3', 'someone-else']), 'carol-3').errors.join('\n'), /handle someone-else is not the github login carol-3/);
  assert.equal(pr(doc(['alice-1'], ['Bob2'], ['carol-3', 'CAROL-3']), 'carol-3').ok, true, 'case aside');
  for (const bad of ['-carol', 'carol_3', 'carol 3', 'c'.repeat(40), '', 'carol--3x'.replace('x', '-')]) assert.equal(pr(doc(['alice-1'], ['Bob2'], [bad]), bad || 'x').ok, false, JSON.stringify(bad));
});

test('4. one entry per github; no edit or removal of anyone else; exactly one entry added; only CONTRIBUTORS.json changed', () => {
  assert.match(pr(doc(['alice-1'], ['Bob2'], ['bob2']), 'bob2').errors.join('\n'), /bob2 is listed already/);
  assert.match(pr(doc(['alice-1'], ['carol-3']), 'carol-3').errors.join('\n'), /Bob2 was removed or changed/);
  assert.match(pr(doc(['alice-1'], ['Bob2', 'bob2'], ['carol-3']), 'carol-3').errors.join('\n'), /Bob2 was removed or changed/);
  assert.match(pr(doc(['alice-1'], ['Bob2'], ['carol-3'], ['dave']), 'carol-3').errors.join('\n'), /exactly one entry/);
  assert.match(pr(doc(['alice-1'], ['Bob2']), 'carol-3').errors.join('\n'), /exactly one entry/);
  assert.match(pr(doc(['alice-1'], ['Bob2'], ['carol-3']), 'carol-3', ['CONTRIBUTORS.json', 'tools/rare.sh']).errors.join('\n'), /changes only CONTRIBUTORS.json/);
});

test('5. the file is strict JSON of one shape: no other key, no other field, a size limit', () => {
  for (const head of ['not json', '[]', '{"contributors": {}}', '{"contributors": [], "x": 1}', doc(['alice-1'], ['Bob2']).replace('"Bob2"\n    }', '"Bob2",\n      "note": "hi"\n    }'), 'x'.repeat(1_000_001)])
    assert.equal(pr(head, 'carol-3').ok, false, head.slice(0, 40));
});

test('6. main itself (no author): a valid file passes; the empty starting file passes', () => {
  assert.equal(check({ head: BASE }).ok, true);
  assert.equal(check({ head: '{\n  "contributors": []\n}\n' }).ok, true);
  assert.equal(check({ head: doc(['a1'], ['A1']) }).ok, false, 'a github listed twice, case aside');
});
