import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {completeLibrary} from '../offline/library.js';
import {normaliseMovements} from './manualMovements.js';
import {normalizeAlternativeTriggers} from './scenarioTriggers.js';
import {matchingUnpublishedScenarios} from './unpublishedSuggestions.js';

const alternative = {failedPoints:[],ra:[],tp:[8],blockedTracks:[]};
const scenario = {...alternative,tp:[],failedPoints:['P06'],alternativeTriggers:[alternative],
  movements:[{kind:'mission',mission:1554},{kind:'shuttle',from:'3A1',to:'3B1',track:1}]};
const record = {id:'a',name:'Example',scenario,revision:1,updatedAt:1000};
const normalize = raw => ({...raw,movements:normaliseMovements(raw.movements),
  alternativeTriggers:normalizeAlternativeTriggers(raw.alternativeTriggers)});

test('offline copies keep both libraries, ordering, movements and alternative triggers',()=>{
  const entries=completeLibrary([record,{...record,id:'b',publishedAt:1000}],normalize);
  assert.deepEqual(entries.map(r=>!!r.publishedAt),[false,true]);
  assert.equal(matchingUnpublishedScenarios(alternative,entries).length,2);
  assert.deepEqual(entries[0].scenario.movements,scenario.movements);
  assert.deepEqual(completeLibrary([],normalize),[]);
  assert.equal(completeLibrary([{...record,updatedAt:null}],normalize)[0].updatedAt,null);
});

test('an incomplete response cannot replace a complete copy',()=>{
  for(const items of [null,[record,record],[{...record,scenario:null}],
    [{...record,scenario:{...scenario,movements:[{kind:'mission',mission:-1}]}}],
    [{...record,scenario:{...scenario,alternativeTriggers:[{ra:[99]}]}}]]) {
    assert.throws(()=>completeLibrary(items,normalize));
  }
});

function harness(fetch) {
  const listeners={},cache=new Map();
  const origin='https://example.test';
  const self={location:{origin},addEventListener:(key,fn)=>{listeners[key]=fn;},skipWaiting(){}};
  const caches={open:async()=>({put:(key,value)=>cache.set(key,value)}),match:key=>cache.get(key),delete:()=>cache.clear()};
  runInNewContext(readFileSync(new URL('../../scripts/simulator-worker.js',import.meta.url),'utf8'),{
    paths:['/','/assets/ui.js'],version:'abc',self,fetch,caches,Response,URL,setTimeout,clearTimeout,AbortController
  });
  return {
    cache,
    install(){let result;listeners.install({waitUntil(p){result=p;}});return result;},
    request(path,method='GET',mode='navigate'){
      let result;
      listeners.fetch({request:{method,mode,url:new URL(path,origin).href,headers:new Headers()},respondWith(p){result=p;}});
      return result;
    }
  };
}
const html=()=>new Response('<meta name="asp-build" content="abc">',{headers:{'Content-Type':'text/html'}});
test('API, writes, third parties and arbitrary paths are never served by the worker',()=>{
  const h=harness(()=>assert.fail());
  for(const path of ['/api/auth/session','/api/scenarios?scope=all','/api/cursors','https://elsewhere.test/','/other']){
    assert.equal(h.request(path),undefined);
    assert.equal(h.request(path,'POST'),undefined);
  }
  assert.equal(h.request('/','POST'),undefined);
});
test('an invalid shell or an HTML fallback for a missing asset aborts installation',async()=>{
  for(const fetch of [html,()=>new Response('No service',{status:503})]){
    const h=harness(fetch);
    await assert.rejects(h.install(),/Missing or mismatched/);
    assert.equal(h.cache.size,0);
  }
});
test('navigation tolerates network, HTTP and captive portal failures and sees a new version on refresh',async()=>{
  let network;
  const h=harness(req=>req==='/' ? html(): typeof req==='string'? new Response('app'):network());
  await h.install();
  for(const failure of [()=>{throw new Error('offline');},()=>new Response('',{status:503}),()=>new Response('portal')]){
    network=failure;
    assert.equal(await h.request('/?point=P06'),h.cache.get('/'));
  }
  const next=html();
  network=()=>next;
  assert.equal(await h.request('/'),next);
  const previous=new Response('<title>RIYADH METRO LINE 3 ASP</title><script src="/assets/index-a.js"></script><div id="root"></div>',{headers:{'Content-Type':'text/html'}});
  network=()=>previous;
  assert.equal(await h.request('/'),previous);
});
