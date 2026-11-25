import test from 'node:test';
import assert from 'node:assert/strict';
import {makeViewLink, readViewLink, sharedMovements} from './viewLink.js';
import {aspPreviewTitle} from './aspPreview.js';

const from = 'https://l3-asp-hub.pages.dev/?scenario=p06&v=previous#simulator';
const camera = {view:'full',zoom:1.5,scale:.7,anchor:{location:534.25,y:150},showTrainMarkers:true};
const point = {failedPoints:['P06'],ra:[],tp:[],blockedTracks:[]};
const mission = {kind:'mission',mission:1554};
const shuttle = {kind:'shuttle',from:'3A1',to:'3B1',track:1};
const marker = {id:'m',from:'3B2',to:'3C2',track:1,position:.35,trainId:'T07'};
const input = {name:'خطة ١٣ · ASP 13',context:'Suggested ASP',
  matchedTrigger:{kind:'alternative',index:2,group:point},
  scenario:{...point,movements:[mission,shuttle],strandedTrains:[marker]},camera};
const read = link => readViewLink(new URL(link).hash);
function payload(hash) {
  return JSON.parse(Buffer.from(hash.slice('#simulator/view/'.length),'base64url').toString());
}
function hash(value) {
  return '#simulator/view/' + Buffer.from(JSON.stringify(value)).toString('base64url');
}

test('a detached view carries its selected trigger, drawn movements, train ID, camera and marker preference',()=>{
  const url=new URL(makeViewLink(from,{...input,scenario:{...input.scenario,notes:'private note',alternativeTriggers:[point]},
    auth:'private session',revision:9}));
  assert.equal(url.origin+url.pathname,'https://l3-asp-hub.pages.dev/');
  assert.equal(url.search,'');
  assert.equal(JSON.stringify(payload(url.hash)).includes('private'),false);
  const result=readViewLink(url.hash);
  assert.deepEqual(result.camera,camera);
  assert.deepEqual(result.preview.matchedTrigger,input.matchedTrigger);
  assert.equal(result.preview.shared,true);
  assert.equal(result.preview.name,input.name);
  assert.equal(result.preview.history.present,result.preview.original);
  const scene=JSON.parse(result.preview.history.present);
  assert.deepEqual(scene.failedPoints,point.failedPoints);
  assert.deepEqual(scene.movements,[mission,shuttle]);
  assert.deepEqual(scene.strandedTrains,[marker]);
  assert.equal(scene.alternativeTriggers,undefined);
  assert.equal(result.preview.activeSavedId,undefined);
  assert.equal(makeViewLink(from,input),url.href);
});

test('modified and unsaved empty views round-trip without recreating normal service',()=>{
  const original={...point,movements:[mission]};
  const modified=read(makeViewLink(from,{...input,original})).preview;
  assert.deepEqual(JSON.parse(modified.original).movements,[mission]);
  assert.equal(aspPreviewTitle(modified),input.name.toUpperCase()+' WITH MODIFICATION');
  const blank=read(makeViewLink(from,{name:'New Scenario',scenario:{},camera:{...camera,showTrainMarkers:false}}));
  assert.deepEqual(JSON.parse(blank.preview.history.present).movements,[]);
  assert.equal(JSON.parse(blank.preview.history.present).movementsEdited,true);
  assert.equal(blank.camera.showTrainMarkers,false);
});

test('malformed data, unrecognized fields and invalid route or camera data cannot partially restore a view',()=>{
  const data=payload(new URL(makeViewLink(from,input)).hash);
  assert.equal(readViewLink('#saved'),null);
  for (const bad of ['#simulator/view/!','#simulator/view/'+ 'A'.repeat(132000),
    hash({...data,v:2}),hash({...data,revision:1}),hash({...data,scene:{failedPoints:['P99']}}),
    hash({...data,scene:{...data.scene,alternativeTriggers:[]}}),
    hash({...data,scene:{movements:[{kind:'mission',mission:99999}]}}),
    hash({...data,camera:{...camera,zoom:1000}}),hash({...data,sourceId:'../oops'}),
    hash({...data,trigger:{...data.trigger,index:-1}}),hash({...data,trigger:{...data.trigger,group:{ra:[3]}}}),
    hash({...data,name:'line\nbreak'})]) {
    assert.ok(readViewLink(bad).error);
  }
});

test('sharing preserves unavailable suggested missions and their ordering in both suggested and saved ASPs',()=>{
  const blocked={kind:'mission',mission:1533};
  const suggested=[blocked,mission,shuttle];
  const displayed=[{mission:1554},{from:'3A1',to:'3B1',fromTrack:1}];
  for (const explicitOnly of [true,false]) {
    const movements=sharedMovements({selected:explicitOnly?suggested:[],suggested,displayed,explicitOnly});
    assert.deepEqual(movements,suggested);
    const scenario={...point,movements};
    const restored=read(makeViewLink(from,{...input,scenario,original:scenario})).preview;
    assert.equal(restored.original,restored.history.present);
    assert.equal(aspPreviewTitle(restored),input.name.toUpperCase());
    assert.deepEqual(JSON.parse(restored.history.present).movements,suggested);
  }
  assert.deepEqual(sharedMovements({selected:suggested,suggested,displayed:[{mission:1554}],independent:true}),[mission]);
});
