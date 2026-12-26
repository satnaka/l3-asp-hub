import {test} from 'node:test';
import assert from 'node:assert/strict';
import {diagramReset,isDiagramSpace} from '../map/diagramReset.js';

function fixture(pointerType='touch'){
  let resets=0;
  const events=diagramReset(event=>event.empty,()=>resets++);
  const point=(timeStamp,extra={})=>({
    timeStamp,pointerType,pointerId:1,isPrimary:true,button:0,clientX:70,clientY:100,empty:true,...extra
  });
  const tap=(time,extra={})=>{
    events.down(point(time,extra));
    return events.up(point(time+30,extra));
  };
  return {events,point,tap,resets:()=>resets};
}

test('two taps in the same empty area reset once, even with a synthetic double click',()=>{
  const {tap,events,point,resets}=fixture();
  assert.ok(tap(0),'consume the blank tap before WebKit sends a click to nearby artwork');
  assert.equal(resets(),0);
  assert.ok(tap(170,{clientX:76,pointerId:2}));
  events.doubleClick(point(220));
  assert.equal(resets(),1);
  assert.ok(!tap(280,{empty:false}),'allow clicks on diagram elements');
});

test('slow, distant, non-primary or interrupted taps never count as a pair',()=>{
  for(const interrupt of [
    ({tap})=>tap(500),
    ({tap})=>tap(100,{clientX:105}),
    ({tap})=>tap(100,{empty:false}),
    ({tap})=>tap(100,{isPrimary:false}),
    ({tap,events})=>{events.cancel();tap(170);},
    ({events,point})=>{events.down(point(100));events.up(point(505));},
    ({events,point})=>{events.down(point(100));events.up(point(135,{empty:false}));},
    ({events,point})=>{events.down(point(100));events.move(point(110,{clientY:118}));events.up(point(135));}
  ]){
    const f=fixture();
    f.tap(0);
    interrupt(f);
    assert.equal(f.resets(),0);
  }
});

test('mouse reset follows native double click only after two empty clicks',()=>{
  const {events,point,tap,resets}=fixture('mouse');
  let prevented=false;
  const doubleClick=()=>events.doubleClick(point(350,{preventDefault:()=>{prevented=true;}}));
  tap(0,{empty:false});tap(100);
  doubleClick();
  assert.equal(resets(),0);
  events.down(point(160));events.move(point(180,{clientX:100}));events.up(point(200));
  tap(250);doubleClick();
  assert.equal(resets(),0);
  tap(300);
  assert.equal(resets(),0);
  doubleClick();
  assert.equal(resets(),1);
  assert.equal(prevented,true);
});

test('hit testing checks artwork beneath pointer capture and excludes scaled scrollbars',()=>{
  let hit,checking=false;
  const svg={};
  const art={setAttribute(){checking=true;},removeAttribute(){checking=false;},querySelector:()=>svg};
  const port={
    ownerDocument:{elementFromPoint(){assert.ok(checking);return hit;}},
    clientWidth:190,offsetWidth:200,clientHeight:90,offsetHeight:100,
    getBoundingClientRect:()=>({left:0,top:0,width:160,height:80})
  };
  const check=(clientX,clientY)=>isDiagramSpace(port,art,{clientX,clientY});
  for(hit of [port,art,svg])assert.ok(check(45,36));
  hit=port;
  assert.equal(check(156,36),false);
  assert.equal(check(45,75),false);
  hit={};
  assert.equal(check(45,36),false);
  assert.equal(checking,false);
});
