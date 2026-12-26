import test from 'node:test';
import assert from 'node:assert/strict';
import {fleetSectors} from './fleetSectors.js';
import {evaluateMovement} from './manualMovements.js';
import {AREAS, STATIONS} from './network.js';
import {loops, shuttle} from './routes.js';

const train = (id, track, station, offset = 0) => ({id, track, position:STATIONS.indexOf(station) + offset});

test('A full-line loop includes every train once, independent of search previews', () => {
  for (const count of [20,40]) {
    const trains = Array.from({length:count}, (_,i) => ({
      id:String(i+1), track:i%2+1, position:Math.floor(i/2)*(count===20?2:1),
    }));
    const {sectors,ambiguous} = fleetSectors([loops.get(1539),{...loops.get(1533),glance:true}], trains);
    assert.equal(sectors.length,1);
    assert.deepEqual(sectors[0].trainIds,trains.map(t=>t.id));
    assert.deepEqual(sectors[0].tracks,[1,2]);
    assert.equal(sectors[0].shared,false);
    assert.deepEqual(ambiguous,[]);
  }
});

test('A split ASP excludes the gap and reversal tails, retaining track and platform restrictions', () => {
  const snapshot = fleetSectors([loops.get(1533),loops.get(1594)], [
    train('01',1,'3B2'), train('02',1,'3B2',.25), train('03',2,'3D2'),
    train('04',2,'3E1',.9), train('05',1,'3E2',.5), train('06',2,'3K1'),
    train('07',1,'3D2'), train('08',2,'3C2',.1),
  ], [{station:'3D2',track:'2'}], [AREAS.tp[5]]);
  assert.deepEqual(snapshot.sectors.map(s=>s.trainIds),[['01'],['05','06']]);
  assert.deepEqual(snapshot.unassigned,['02','04','07']);
  assert.deepEqual(snapshot.blocked,['03','08']);
  assert.deepEqual(snapshot.ambiguous,[]);
});

test('Equivalent missions and reverse shuttles collapse, but the two shuttle tracks remain distinct', () => {
  const numbered = evaluateMovement({kind:'mission',mission:1331}).service;
  const {sectors} = fleetSectors([shuttle('3B1','3A1',1),numbered,shuttle('3A1','3B1',2)], [
    train('01',2,'3A1',.5),train('02',1,'3A2'),
  ]);
  assert.deepEqual(sectors.map(s=>[s.from,s.to,s.label,s.trainIds,s.shared]),[
    ['3A1','3B1','1331 · T1',['02'],false],['3A1','3B1','Shuttle · T2',['01'],false],
  ]);
  const aliases = fleetSectors([loops.get(1533),loops.get(1557)], [train('03',1,'3A1')]);
  assert.equal(aliases.sectors.length,1);
  assert.deepEqual(aliases.sectors[0].trainIds,['03']);
  assert.equal(aliases.sectors[0].services.length,2);
});

test('The shared terminal is ambiguous only on a platform both sectors actually serve', () => {
  const {sectors,ambiguous,eligibleById} = fleetSectors([loops.get(1533),loops.get(1544)], [
    train('01',1,'3B2'),train('02',2,'3B2'),train('03',1,'3C2'),
  ]);
  assert.ok(sectors.every(s=>s.shared));
  assert.deepEqual(sectors.map(s=>s.trainIds),[['01'],['03']]);
  assert.deepEqual(ambiguous,['02']);
  assert.deepEqual(eligibleById,{'02':sectors.map(s=>s.key)});
});

test('A partial loop does not cover the other track beyond the actual crossover', () => {
  const {sectors,unassigned} = fleetSectors([loops.get(1596)], [
    train('01',1,'3E3'),train('02',2,'3E3'),train('03',1,'3E3',.25),train('04',1,'3E3',.8),
  ]);
  assert.equal(sectors[0].partial,true);
  assert.deepEqual(unassigned,['01','03']);
  assert.deepEqual(sectors[0].trainIds,['02','04']);
  assert.equal(fleetSectors([loops.get(1594)],[]).sectors[0].partial,false);
});

test('Unconfirmed geometry does not establish a sector', () => {
  const {sectors,unassigned}=fleetSectors([loops.get(1542)], [train('01',2,'3B2')]);
  assert.deepEqual(sectors,[]);
  assert.deepEqual(unassigned,['01']);
});
