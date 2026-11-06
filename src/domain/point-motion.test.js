import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, MISSIONS, POINTS } from './engine.js';
import { loops } from './routes.js';
import { pointById, stationX } from './network.js';

const pointResults = [
  [[1,2],1537,1],[[3,4],1544,3],[[5,6],1554,4],[[7],1594],[[8],1533,8],[[9],1539],
  [[10,11],1596],[[12,13,14,15],1561],[[16,17,18,19,21,23],1566],[[20,25],1569],
  [[22,24,27,29],1572],[[26,31],1536,22],
];

test('each of the 29 source points retains its selected mission, row and scope',()=>{
  const audited=new Set();
  for(const [numbers,mission,plan] of pointResults)for(const n of numbers){
    const id='P'+String(n).padStart(2,'0');
    audited.add(id);
    const r=evaluate({failedPoints:[id]});
    assert.equal(r.matches[0]?.plan,plan,id);
    const selected=r.services.find(s=>s.mission);
    assert.equal(selected?.mission,mission,id);
    assert.equal(selected.row,MISSIONS.find(m=>m.id===mission).row,id);
    assert.ok(r.sources.some(source=>source.includes('row '+selected.row+' · DID '+mission)),id);
    if(plan===22){
      assert.equal(r.status,'review',id);
      assert.equal(selected.waypoints,undefined,id);
      assert.match(selected.animationReason,/3J2.*3K1 PF2/,id);
      continue;
    }
    for(const service of r.services){
      assert.ok(service.waypoints.length>2,id);
      assert.ok(!service.points.includes(id),id);
      const p=pointById[id];
      assert.ok(!service.spans.some(span=>span.track===p.track&&span.start<=p.x&&span.end>=p.x),id);
    }
  }
  assert.deepEqual(audited,new Set(POINTS.map(p=>p.id)));
});

test('candidate waypoint loops close, visit the named platforms, follow every crossover and model dwell before reversal',()=>{
  const routes=[...loops.values(),...evaluate({plan:12}).services,...evaluate({plan:13}).services];
  for(const r of routes){
    if(!r.waypoints){assert.ok(r.animationReason);continue;}
    const path=r.waypoints;
    const first=path[0],last=path.at(-1);
    assert.deepEqual([last.x,last.track],[first.x,first.track],r.id);
    assert.ok(path.some(v=>v.station===r.from&&v.track===r.fromTrack),r.id+' from');
    assert.ok(path.some(v=>v.station===r.to&&v.track===r.toTrack),r.id+' to');
    const visits=new Set(path.map(v=>v.point).filter(Boolean));
    assert.deepEqual(visits,new Set(r.points),r.id+' topology');
    for(const v of path){
      if(v.station)assert.equal(v.x,stationX(v.station,v.track),r.id);
      if(v.point){assert.equal(v.x,pointById[v.point].x,r.id);assert.equal(v.track,pointById[v.point].track,r.id);}
      assert.ok(r.spans.some(s=>s.track===v.track&&s.start<=v.x&&v.x<=s.end),r.id);
    }
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      if(a.track!==b.track){
        assert.ok(a.point&&b.point,r.id+' transition uses two numbered switches');
        const set=[a.point,b.point];
        assert.ok([r.westPoints,r.eastPoints].some(ps=>set.every(p=>ps.includes(p))),r.id);
      }
    }
    const xs=path.map(v=>v.x);
    for(let i=1;i<xs.length-1;i++)assert.ok((xs[i]-xs[i-1])*(xs[i+1]-xs[i])>=0,r.id+' reversal needs a dwell');
  }
});

test('all explicit source holds remain unavailable in independent candidate previews',()=>{
  const r=evaluate({failedPoints:['P09']});
  for(const id of [1542,1558,1559,1560,1575]){
    const o=r.options.find(o=>o.mission===id);
    assert.ok(['blocked','review'].includes(o.status));
    assert.equal(o.service,undefined);
    assert.ok(loops.get(id).animationReason);
  }
  assert.equal(r.title,'Suggested Normal Loop');
  assert.ok(!r.matches.length);
  const through=evaluate({failedPoints:['P07']});
  assert.match(through.blocked.find(o=>o.title==='DID 1539').reason,/straight-through position is unconfirmed/);
});

test('the pocket and west/east reversal envelopes are screened from the exact displayed vertices',()=>{
  const pocket=loops.get(1553);
  assert.ok(pocket.waypoints.some(p=>p.track===0&&p.x===498));
  const p=w=>w.waypoints.filter(v=>v.point).map(v=>v.point);
  assert.deepEqual(p(pocket).slice(-4),['P08','P09','P09','P07']);
  assert.deepEqual(p(loops.get(1541)).slice(0,4),['P07','P09','P09','P08']);
  for(const id of [1540,1541,1545,1546,1548,1551,1552,1553,1554]){
    const r=evaluate({ra:[7]});
    assert.equal(r.options.find(o=>o.mission===id).status,'blocked',String(id));
  }
  const beforeE2=evaluate({ra:[8]}).options.find(o=>o.mission===1593);
  assert.equal(beforeE2.status,'blocked');
  const beyondF1=evaluate({tp:[12]}).options.find(o=>o.mission===1567);
  assert.equal(beyondF1.status,'blocked');
});
