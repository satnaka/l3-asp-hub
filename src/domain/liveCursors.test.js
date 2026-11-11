import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizedPointer, parseCursorMessage, updateCursorPeers, visibleCursorPeers} from './liveCursors.js';

const user = {id: 'editor-1', displayName: 'Rail Controller', color: '#00B8F5'};
const cursor = {type: 'cursor', user, x: .4, y: .6, view: 'simulator', visible: true, updatedAt: 1000};
const parse = value => parseCursorMessage(JSON.stringify(value));

test('presence accepts only bounded identity and viewport messages, stripping unexpected fields', () => {
  assert.deepEqual(parse({...cursor, password: 'must-not-be-retained'}), cursor);
  assert.deepEqual(parse({type: 'welcome', self: user}), {type: 'welcome', self: user});
  assert.deepEqual(parse({type: 'welcome', self: null}), {type: 'welcome', self: null});
  for (const invalid of [
    {...cursor, x: -1}, {...cursor, y: 1.1}, {...cursor, x: null},
    {...cursor, view: 'account'}, {...cursor, visible: 'true'},
    {...cursor, user: {...user, color: 'url(unsafe)'}},
    {...cursor, user: {...user, displayName: 'x'.repeat(81)}},
    {type: 'snapshot', cursors: Array(4).fill(cursor)},
    {type: 'snapshot', cursors: [{...cursor, y: '0.5'}]},
  ]) assert.equal(parse(invalid), null);
  assert.equal(parseCursorMessage('{bad'), null);
  assert.equal(parseCursorMessage('x'.repeat(12001)), null);
});

test('pointer positions stay normalized independently of workspace zoom and viewport size', () => {
  assert.deepEqual(normalizedPointer(683, 384, 1366, 768), {x: .5, y: .5});
  assert.deepEqual(normalizedPointer(-10, 800, 1366, 768), {x: 0, y: 1});
  assert.equal(normalizedPointer(10, 10, 0, 768), null);
  assert.equal(normalizedPointer(NaN, 10, 1366, 768), null);
});

test('updates replace each user, exclude self/other views, and expire by local receipt time', () => {
  let peers = updateCursorPeers([], cursor, 100000);
  peers = updateCursorPeers(peers, {...cursor, x: .7}, 100001);
  assert.equal(peers.length, 1);
  assert.equal(peers[0].x, .7);
  assert.equal(visibleCursorPeers(peers, 'simulator', 'viewer', 114999).length, 1);
  assert.equal(visibleCursorPeers(peers, 'simulator', 'viewer', 115001).length, 0);
  assert.equal(visibleCursorPeers(peers, 'simulator', user.id, 100002).length, 0);
  assert.equal(visibleCursorPeers(peers, 'missions', 'viewer', 100002).length, 0);
  assert.deepEqual(updateCursorPeers(peers, {...cursor, visible: false}), []);
  assert.deepEqual(updateCursorPeers(peers, {type: 'leave', userId: user.id}), []);
  assert.deepEqual(updateCursorPeers(peers, {type: 'snapshot', cursors: []}), []);
});
