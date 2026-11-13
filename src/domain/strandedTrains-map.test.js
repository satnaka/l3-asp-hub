import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, PLANS } from './engine.js';
import { STATIONS } from './network.js';
import { interstationSegments, normaliseStrandedTrains } from './strandedTrains.js';
import { buildScene, displayStationX, railY, strandedTrainLocationAtX } from '../map/geometry.js';

const modes = [
  ['Compact Dashboard', 'compact', 532, true],
  ['Compact GIF', 'compact', undefined, false],
  ['Full-Line GIF', 'full', undefined, false],
];

test('interstation click intervals follow real adjacent stations on both displayed rails', () => {
  for (const [, view, width, fit] of modes) {
    const scene = buildScene({}, { services: [] }, view, width, fit);
    assert.equal(scene.interstationSegments.length, (STATIONS.length - 1) * 2);
    for (const track of [1, 2]) {
      const actual = scene.interstationSegments.filter(segment => segment.track === track);
      assert.deepEqual(actual.map(({ from, to }) => [from, to]), interstationSegments(track).map(({ from, to }) => [from, to]));
      for (const segment of actual) {
        assert.equal(segment.x1, scene.x(displayStationX(segment.from, track)));
        assert.equal(segment.x2, scene.x(displayStationX(segment.to, track)));
        assert.equal(segment.y, railY(track));
        assert.ok(segment.x2 > segment.x1);
      }
    }
  }
});

test('stranded positions stay between their displayed endpoints in dashboard and GIF scenes', () => {
  for (const track of [1, 2]) for (const gap of interstationSegments(track)) {
    const marker = { id: 'stranded-test', from: gap.from, to: gap.to, track, position: .37 };
    const scenario = { strandedTrains: [marker] };
    for (const [name, view, width, fit] of modes) {
      const scene = buildScene(scenario, { services: [] }, view, width, fit);
      const rendered = scene.strandedTrains[0];
      const segment = scene.interstationSegments.find(item => item.from === gap.from && item.to === gap.to && item.track === track);
      assert.ok(scene.stations.includes(gap.from) && scene.stations.includes(gap.to), name);
      assert.ok(segment.visible, name);
      assert.ok(!scene.breaks.some(x => x > segment.x1 && x < segment.x2), name + ': no omitted section inside marker gap');
      assert.deepEqual(rendered.pose, { x: segment.x1 + (segment.x2 - segment.x1) * .37, y: railY(track), angle: 0 });
      assert.deepEqual(scene.alerts, [{ kind: 'stranded-train', id: marker.id, x: rendered.x, y: rendered.y }], name + ': marker-only scenes retain a GIF pulse');
      assert.deepEqual(scene.routes, []);
      assert.equal(scene.outages.size, 0);
    }
    assert.deepEqual(scenario, { strandedTrains: [marker] });
  }
});

test('stranded train markers do not alter plan evaluation, routes or blocked platforms', () => {
  const marker = { id: 'stranded-reference', from: '3F1', to: '3F2', track: 2, position: .5 };
  for (const plan of PLANS) {
    const original = { plan: plan.id };
    const marked = { ...original, strandedTrains: [marker] };
    const result = evaluate(original);
    assert.deepEqual(evaluate(marked), result, 'ASP ' + plan.id);
    const before = buildScene(original, result, 'full');
    const after = buildScene(marked, result, 'full');
    assert.deepEqual(after.routes, before.routes, 'ASP ' + plan.id + ': movement geometry unchanged');
    assert.deepEqual(after.outages, before.outages, 'ASP ' + plan.id + ': outage rules unchanged');
  }
});

test('invalid marker data is not rendered as a guessed position', () => {
  const scene = buildScene({ strandedTrains: [
    { id: 'bad-gap', from: '3A1', to: '3K1', track: 1, position: .5 },
    { id: 'bad-track', from: '3A1', to: '3A2', track: 0, position: .5 },
    { id: 'bad-position', from: '3A1', to: '3A2', track: 1, position: NaN },
  ] }, { services: [] });
  assert.deepEqual(scene.strandedTrains, []);
  assert.deepEqual(scene.alerts, []);
});

test('dragging a marker resolves adjacent gaps on the same track in either direction', () => {
  for(const [,view,width,fit] of modes)for(const track of [1,2]){
    const marker={id:'drag-test',from:'3F1',to:'3F2',track,position:.5};
    const scene=buildScene({strandedTrains:[marker]},{services:[]},view,width,fit);
    for(const segment of scene.interstationSegments.filter(item=>item.track===track)){
      const moved=strandedTrainLocationAtX(scene,scene.strandedTrains[0],segment.x1+(segment.x2-segment.x1)*.73);
      assert.equal(moved.id,marker.id);
      assert.equal(moved.track,track);
      assert.deepEqual([moved.from,moved.to],[segment.from,segment.to]);
      assert.ok(Math.abs(moved.position-.73)<1e-10);
      assert.deepEqual(normaliseStrandedTrains([moved]),[moved]);
    }
    assert.deepEqual(scene.scenario.strandedTrains,[marker]);
  }
});

test('drag positions clamp at the mainline station extent and retain boundary/no-op identity', () => {
  for(const track of [1,2])for(const [,view,width,fit] of modes){
    const marker={id:'drag-clamp',from:'3F1',to:'3F2',track,position:.42};
    const scene=buildScene({strandedTrains:[marker]},{services:[]},view,width,fit);
    const rail=scene.interstationSegments.filter(item=>item.track===track);
    assert.deepEqual(strandedTrainLocationAtX(scene,marker,-10000),{id:marker.id,from:rail[0].from,to:rail[0].to,track,position:0});
    assert.deepEqual(strandedTrainLocationAtX(scene,marker,10000),{id:marker.id,from:rail.at(-1).from,to:rail.at(-1).to,track,position:1});
    assert.deepEqual(strandedTrainLocationAtX(scene,scene.strandedTrains[0],scene.strandedTrains[0].x),marker);
    const current=rail.find(item=>item.from===marker.from&&item.to===marker.to);
    assert.deepEqual(strandedTrainLocationAtX(scene,marker,current.x1),{...marker,position:0});
    assert.deepEqual(strandedTrainLocationAtX(scene,marker,current.x2),{...marker,position:1});
  }
});

test('dragging into an omitted compact gap persists through save and both GIF scene formats', () => {
  for(const track of [1,2]){
    const marker={id:'drag-compact',from:'3A1',to:'3A2',track,position:.25};
    const scene=buildScene({strandedTrains:[marker]},{services:[]},'compact',532,true);
    const gap=scene.interstationSegments.find(item=>item.track===track&&item.from==='3E4'&&item.to==='3E5');
    assert.equal(gap.visible,false,'test destination is initially omitted');
    const moved=strandedTrainLocationAtX(scene,marker,gap.x1+(gap.x2-gap.x1)*.6);
    const saved=JSON.parse(JSON.stringify({strandedTrains:[moved]}));
    for(const [name,view,width,fit] of modes){
      const restored=buildScene(saved,{services:[]},view,width,fit);
      const target=restored.interstationSegments.find(item=>item.track===track&&item.from===moved.from&&item.to===moved.to);
      const actual=restored.strandedTrains[0];
      assert.ok(target.visible,name);
      assert.ok(Math.abs(actual.x-(target.x1+(target.x2-target.x1)*.6))<1e-8,name);
      assert.equal(actual.y,railY(track));
      assert.deepEqual(strandedTrainLocationAtX(restored,actual,actual.x),moved);
      assert.equal(restored.alerts[0].kind,'stranded-train');
    }
  }
});

test('moving a marker preserves all 23 plan evaluations and routing geometry', () => {
  const marker={id:'drag-plan',from:'3A1',to:'3A2',track:1,position:.5};
  for(const plan of PLANS){
    const scenario={plan:plan.id,strandedTrains:[marker]},result=evaluate(scenario);
    const before=buildScene(scenario,result,'full');
    const gap=before.interstationSegments.find(item=>item.track===1&&item.to==='3K1');
    const moved=strandedTrainLocationAtX(before,marker,(gap.x1+gap.x2)/2);
    const updated={...scenario,strandedTrains:[moved]};
    assert.deepEqual(evaluate(updated),result,'ASP '+plan.id);
    const after=buildScene(updated,result,'full');
    assert.deepEqual(after.routes,before.routes);
    assert.deepEqual(after.outages,before.outages);
  }
});

test('drag helper rejects invalid coordinates, malformed markers and missing same-track geometry', () => {
  const marker={id:'drag-invalid',from:'3A1',to:'3A2',track:1,position:.5};
  const scene=buildScene({strandedTrains:[marker]},{services:[]});
  for(const x of [NaN,Infinity,-Infinity,undefined,null,'100'])assert.equal(strandedTrainLocationAtX(scene,marker,x),null);
  assert.equal(strandedTrainLocationAtX(scene,{...marker,track:0},100),null);
  assert.equal(strandedTrainLocationAtX(scene,{...marker,to:'3K1'},100),null);
  assert.equal(strandedTrainLocationAtX(null,marker,100),null);
  assert.equal(strandedTrainLocationAtX({interstationSegments:scene.interstationSegments.filter(item=>item.track===2)},marker,100),null);
});
