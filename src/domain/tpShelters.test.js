import test from 'node:test';
import assert from 'node:assert/strict';
import { AREAS } from './network.js';
import { indicatedShelters } from './tpShelters.js';

const ids = tp => indicatedShelters(Object.freeze(tp)).map(shelter => shelter.id);

test('a shelter needs both keys, in either order, and only the five specified pairs match', () => {
  const pairs = { '1,2': '3N1', '2,3': '3N2', '3,4': '3N3', '12,13': '3N4', '13,14': '3N5' };
  assert.deepEqual(ids([]), []);
  for (const { id: a } of AREAS.tp) {
    assert.deepEqual(ids([a]), []);
    for (const { id: b } of AREAS.tp) {
      const keys = [Math.min(a, b), Math.max(a, b)];
      const id = pairs[keys.join(',')];
      assert.deepEqual(indicatedShelters([a, b]), id ? [{ id, keys }] : []);
    }
  }
});

test('shared keys light all matching shelters and clearing a key only clears dependent shelters', () => {
  assert.deepEqual(ids([3, 2, 1]), ['3N1', '3N2']);
  assert.deepEqual(ids([1, 3]), []);
  assert.deepEqual(ids(AREAS.tp.map(area => area.id)), ['3N1', '3N2', '3N3', '3N4', '3N5']);
  assert.deepEqual(ids([1, 2, 3, 4, 12, 14]), ['3N1', '3N2', '3N3']);
  assert.deepEqual(ids([13, 14, 12, 4, 1]), ['3N4', '3N5']);
});
