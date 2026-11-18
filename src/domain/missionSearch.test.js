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

test('From and To filters match the directional endpoints, including corrected mission wording',()=>{
  const ids=(from,to,query='')=>searchMissions(query,'start',{from,to}).matches.map(record=>record.id);
  assert.ok(ids('3E2','3G2').includes(1590));
  assert.ok(!ids('3E2','3G1').includes(1590));
  assert.deepEqual(ids('3F1','3K1'),[1610,1611,1615,1616]);
  assert.deepEqual(ids('3F1','3K1','1616'),[1616]);
  assert.deepEqual(ids('3F1','3K1','1608'),[]);
  assert.deepEqual(ids('3K1','3F1'),[]);
  assert.ok(ids('','3K1').includes(1616));
  assert.ok(!ids('','3K1').includes(1565));
  assert.ok(ids('3F1','').includes(1608));
  // DID 1546 ends at 3E3 even though its crossover is named 3E2.
  assert.ok(ids('3D1','3E3').includes(1546));
  assert.ok(!ids('3D1','3E2').includes(1546));
  assert.deepEqual(searchMissions('','start',{from:'',to:''}).matches,MISSIONS);
});

test('Enter resolves a complete visible Mission ID, including a pasted label',()=>{
  for(const query of ['1533',' DID1533 ','did 1533','Mission ID 1533','ID 1533']){
    assert.equal(searchMissions(query).exactId,1533);
  }
  for(const query of ['','153','3F1','9999','01533','3A1 to 3B2']){
    assert.equal(searchMissions(query).exactId,null);
  }
  assert.equal(searchMissions('1533','start',{from:'3F1'}).exactId,null);
  assert.equal(searchMissions('1533','start',{from:'3A1',to:'3B2'}).exactId,1533);
});
