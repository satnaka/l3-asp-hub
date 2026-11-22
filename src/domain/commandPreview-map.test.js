import test from 'node:test';
import assert from 'node:assert/strict';
import {commandPreviews,railwayConditionActions} from '../components/railwayCommands.js';
import {AREAS,POINTS,STATIONS} from './network.js';
import {emptyScenario} from './simulatorEngine.js';
import {buildScene} from '../map/geometry.js';

test('every searchable infrastructure location fits the compact map without activating a condition',()=>{
  const scenario=emptyScenario();
  const expectedCount=POINTS.length+AREAS.ra.length+AREAS.tp.length+STATIONS.length*2;
  assert.equal(commandPreviews.size,expectedCount);
  for(const [id,target] of commandPreviews){
    const scene=buildScene(scenario,{},'compact',550,true,target);
    assert.ok(scene.visible(scene.commandPreview.location),id);
    if(target.type==='point')assert.ok(scene.points.some(p=>p.id===target.id),id);
    if(target.station)assert.ok(scene.stations.includes(target.station),id);
    if(['ra','tp'].includes(target.type))assert.equal(scene.areaPreview.id,target.id,id);
    assert.equal(scene.areas.length,0);
    assert.equal(scene.outages.size,0);
  }
  assert.deepEqual(scenario,emptyScenario());
  assert.equal(buildScene(scenario).commandPreview,null);
});

test('workspace commands describe the next action and select their own location',()=>{
  const scenario={...emptyScenario(),failedPoints:['P12'],ra:[6],blockedTracks:[{station:'3F1',track:'1'}]};
  const selected=[];
  const actions=railwayConditionActions(scenario,target=>selected.push(target));
  for(const [id,verb] of [['point-P12','Clear failure'],['platform-3F1-1','Reopen'],['platform-3F1-2','Block'],['ra-6','Deactivate'],['tp-6','Activate']]){
    const action=actions.find(item=>item.id===id);
    assert.ok(action.description.startsWith(verb),action.description);
    action.onSelect();assert.equal(selected.at(-1),commandPreviews.get(id));
  }
});
