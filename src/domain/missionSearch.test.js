import assert from 'node:assert/strict';
import test from 'node:test';
import {MISSIONS} from './catalog.js';
import {missionDescription} from './missionClarifications.js';
import {searchMissions} from './missionSearch.js';

test('station searches immediately isolate departures instead of destination mentions',()=>{
  const {matches,station}=searchMissions('3f1');
  assert.equal(station,'3F1');
  assert.ok(matches.length>0);
  assert.ok(matches.every(record=>missionDescription(record).startsWith('3F1 ')));
  assert.ok(matches.some(record=>record.id===1616));
  assert.ok(!matches.some(record=>record.id===1565));
  const broad=searchMissions('3F1','anywhere').matches;
  assert.ok(broad.some(record=>record.id===1565));
  assert.deepEqual(broad.slice(0,matches.length),matches);
});

test('partial stations and platform aliases use clarified departures consistently',()=>{
  assert.ok(searchMissions('3f').matches.every(record=>missionDescription(record).startsWith('3F')));
  const ids=query=>searchMissions(query).matches.map(record=>record.id);
  assert.deepEqual(ids('3F1 PL2 3K1'),ids('from 3f1 track 2 to 3k1'));
  assert.ok(ids('3F1 PF2 3K1').includes(1616));
  assert.ok(!ids('3F1 PF1 3K1').includes(1616));
});

test('DID lookup, empty queries and no matches remain available',()=>{
  assert.deepEqual(searchMissions('DID1616').matches.map(record=>record.id),[1616]);
  assert.deepEqual(searchMissions('').matches,MISSIONS);
  assert.equal(searchMissions('3F9').matches.length,0);
  assert.equal(searchMissions('no-such-mission').matches.length,0);
});
