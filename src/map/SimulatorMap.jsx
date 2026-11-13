import React, { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { EASE_OUT } from '../components/beui/lib/ease';
import { ChevronDown, Download, ArrowLeftRight, Expand, Focus, LoaderCircle, LockKeyhole, Minimize2, Minus, Pause, Pencil, Play, Plus, Save } from 'lucide-react';
import { ActionButton, Tip } from '../components/ProUI';
import { useNotifications } from '../components/NotificationIsland';
import { aspLabel, titleCase } from '../titleCase.js';
import { HEIGHT, buildScene, colorsFor, routePose, strandedTrainPlacement, strandedTrainLocationInSegment } from './geometry.js';
import { TrackDrawing, MovingTrains } from './TrackDrawing.jsx';
import { AspTimer } from './AspTimer.jsx';
import { StrandedTrainMenu } from './StrandedTrainMenu.jsx';
import { useStrandedTrainDrag } from './useStrandedTrainDrag.js';
import { canvasViewport } from './viewport.js';
import { exportGif } from './exportGif.jsx';
import './map.css';

const Base = memo(TrackDrawing);
function IconButton({label,children,...props}) {
  return <Tip label={label}><ActionButton variant="ghost" size="icon" aria-label={label} title={label} {...props}>{children}</ActionButton></Tip>;
}

function Playback({scene,colors,playing,speed,slider,clock,resetKey}) {
  const wrap=useRef(null),live=useRef(null),previousKey=useRef(null);
  const moving=scene.routes.some(r=>r.path&&!r.service.glance);
  const paint=useCallback(()=>{
    const current=live.current;if(!current)return;
    for(let i=0;i<current.routes.length;i++){
      const p=routePose(current.routes[i],clock.current);
      current.cars[i]?.setAttribute('transform','translate('+p.x+' '+p.y+') rotate('+p.angle+')');
    }
    if(slider.current)slider.current.value=String(Math.round(clock.current*1000));
  },[clock,slider]);
  // Commit the new track geometry and its train positions before the same paint.
  // Hover previews and resizes update this snapshot without restarting playback.
  useLayoutEffect(()=>{
    if(previousKey.current!==resetKey){clock.current=0;previousKey.current=resetKey;}
    live.current={routes:scene.routes.filter(r=>r.path&&!r.service.glance),
      cars:[...wrap.current.querySelectorAll('.l3-moving > g')],cycleSeconds:scene.cycleSeconds};
    paint();
  },[scene,resetKey,paint,clock]);
  useEffect(()=>{
    let previous,raf=0;
    function tick(time){
      if(playing && previous!==undefined)clock.current=(clock.current+Math.min(time-previous,120)*speed/1000/live.current.cycleSeconds)%1;
      previous=time;
      paint();
      if(playing && moving && !document.hidden)raf=requestAnimationFrame(tick);
    }
    const scrub=()=>{if(!playing)tick(performance.now());};
    const resume=()=>{cancelAnimationFrame(raf);previous=undefined;if(!document.hidden)raf=requestAnimationFrame(tick);};
    const el=slider.current;el?.addEventListener('l3-scrub',scrub);
    document.addEventListener('visibilitychange',resume);resume();
    return ()=>{cancelAnimationFrame(raf);el?.removeEventListener('l3-scrub',scrub);document.removeEventListener('visibilitychange',resume);};
  },[playing,moving,speed,clock,slider,paint]);
  return <div ref={wrap} className="l3-motion-layer"><MovingTrains scene={scene} colors={colors} phase={clock.current}/></div>;
}

export function SimulatorMap({scenario,scenarioKey,timerSession,result,onPointClick,onPoint,onStationClick,onAddStrandedTrain,onRemoveStrandedTrain,onMoveStrandedTrain,onUpdateStrandedTrainId,theme='light',view:outerView,onViewChange,scenarioName,
  independentPreview,previewOffer,onPreview,onReturn,missionGlance,areaPreview,onEditScenario,onSaveScenario,scenarioSaved=false,readOnly=false,viewMode=readOnly,showEditAction=true}) {
  const reduceMotion=useReducedMotion();
  const [localView,setView]=useState('compact'),view=outerView||localView;
  const [playing,setPlaying]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [speed,setSpeed]=useState(1),[zoom,setZoom]=useState(1);
  const [{width:viewport,height:viewportHeight},setViewport]=useState({width:900,height:HEIGHT});
  const [expanded,setExpanded]=useState(false),[menu,setMenu]=useState(false),[exporting,setExporting]=useState(false);
  const [trainMenu,setTrainMenu]=useState(null),trainMenuTarget=useRef(null);
  const {notify,beginExport,updateExport,endExport}=useNotifications();
  const viewportHost=useRef(null),scroll=useRef(null),dropdown=useRef(null),trigger=useRef(null),active=useRef(null),slider=useRef(null),clock=useRef(0),pan=useRef(null);
  const id=useId().replace(/:/g,'');
  const closeTrainMenu=useCallback((restore=false)=>{
    if(restore)(trainMenuTarget.current?.isConnected?trainMenuTarget.current:scroll.current)?.focus({preventScroll:true});
    setTrainMenu(null);
  },[]);
  const fitOverview=view==='compact'&&window.matchMedia('(min-width:1024px)').matches;
  const scene=useMemo(()=>{
    const peek=missionGlance?.service;
    const drawing=peek?{...result,services:[...result.services,{...peek,id:'glance-'+peek.id,glance:true}]}:result;
    return buildScene(scenario,drawing,view,viewport,fitOverview,areaPreview);
  },[scenario,result,missionGlance,areaPreview,view,viewport,fitOverview]);
  const openTrainMenu=useCallback((event,item,marker=false)=>{
    if(readOnly)return;
    event.preventDefault();event.stopPropagation();pan.current=null;
    const target=event.currentTarget,svg=target.ownerSVGElement;
    trainMenuTarget.current=marker?target.closest('.l3-stranded-train')?.querySelector('.l3-stranded-train-control')||target:target;
    const matrix=svg?.getScreenCTM();if(!matrix)return;
    const keyboard=event.type==='keydown'||event.type==='click'&&event.detail===0;
    const center=new DOMPoint(marker?item.x:(item.x1+item.x2)/2,item.y).matrixTransform(matrix);
    const client=keyboard?center:new DOMPoint(event.clientX,event.clientY);
    const local=client.matrixTransform(matrix.inverse());
    setMenu(false);
    setTrainMenu({x:client.x,y:client.y,target,
      ...(marker?{marker:item}:{location:strandedTrainLocationInSegment(scene,item,local.x)})});
  },[readOnly,scene]);
  const openSegmentMenu=useCallback((event,segment)=>openTrainMenu(event,segment),[openTrainMenu]);
  const openMarkerMenu=useCallback((event,marker)=>openTrainMenu(event,marker,true),[openTrainMenu]);
  const trainDrag=useStrandedTrainDrag({scene,scroll,readOnly,onMove:onMoveStrandedTrain});
  const c=useMemo(()=>colorsFor(theme,scene.routes),[theme,scene.routes]);
  const committedRoutes=scene.routes.filter(r=>!r.service.glance);
  const moving=committedRoutes.some(r=>r.path);
  const hasAnimation=moving||scene.alerts.length>0;
  const unresolved=committedRoutes.filter(r=>!r.path);
  // Fit both dimensions: the timer and service legend can change the map's
  // available height without changing the browser width.
  const fittedWidth=Math.min(viewport,viewportHeight*scene.width/HEIGHT);
  const naturalWidth=fitOverview?fittedWidth:Math.min(Math.max(viewport,scene.width),viewportHeight*scene.width/HEIGHT);
  const width=Math.max(1,Math.floor(naturalWidth*zoom));
  const beforeGlance=useRef(null);
  const glanceRoute=scene.routes.find(r=>r.service.glance&&r.path);
  const glanceXs=glanceRoute?.path.points.map(point=>point[0]);
  const glanceCenter=glanceXs?(Math.min(...glanceXs)+Math.max(...glanceXs))/2:null;
  const previewCenter=scene.areaPreview?(scene.x(scene.areaPreview.start)+scene.x(scene.areaPreview.end))/2:glanceCenter;
  useEffect(()=>{
    const el=scroll.current;if(!el)return;
    if(previewCenter!==null){
      if(!beforeGlance.current)beforeGlance.current={left:el.scrollLeft,top:el.scrollTop};
      el.scrollTo({left:Math.max(0,previewCenter*width/scene.width-el.clientWidth/2)});
    }else if(beforeGlance.current){el.scrollTo(beforeGlance.current);beforeGlance.current=null;}
  },[previewCenter,width,scene.width,viewport]);
  const previousKey=useRef('');
  const signature=JSON.stringify([scenario,result.services.map(s=>[s.id,s.animation])]);
  useEffect(()=>{
    if(previousKey.current!==signature){active.current?.abort();setMenu(false);}
    previousKey.current=signature;
  },[signature]);
  useEffect(()=>{closeTrainMenu();},[signature,view,zoom,expanded,readOnly,closeTrainMenu]);
  useLayoutEffect(()=>{
    const host=viewportHost.current;if(!host)return;
    let frame=0;
    function resize(){
      // The outer slot never changes size when the inner scrollbars appear.
      // Stable vertical gutters also give us the native horizontal bar's size.
      const el=scroll.current,style=getComputedStyle(host);
      const gutter=Math.max(0,el.offsetWidth-el.clientWidth);
      const next=canvasViewport(parseFloat(style.width),parseFloat(style.height),gutter);
      if(next)setViewport(previous=>previous.width===next.width&&previous.height===next.height?previous:next);
    }
    const obs=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(resize);});
    obs.observe(host);resize();
    return ()=>{cancelAnimationFrame(frame);obs.disconnect();};
  },[]);
  useEffect(()=>()=>{active.current?.abort();},[]);
  useEffect(()=>{
    function click(e){if(dropdown.current&&!dropdown.current.contains(e.target))setMenu(false);}
    function key(e){if(e.key==='Escape'){if(menu){setMenu(false);trigger.current?.focus();}else if(expanded)setExpanded(false);}}
    document.addEventListener('pointerdown',click);document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',click);document.removeEventListener('keydown',key);};
  },[menu,expanded]);
  useEffect(()=>{if(!expanded)return;const before=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=before;};},[expanded]);
  function changeView(v){setView(v);onViewChange?.(v);setZoom(1);if(scroll.current)scroll.current.scrollLeft=0;}
  async function download(v) {
    active.current?.abort();setMenu(false);
    const ctrl=new AbortController();active.current=ctrl;
    const label=v==='full'?'Full-Line GIF':'Compact GIF';
    const clear=()=>endExport(ctrl);
    ctrl.signal.addEventListener('abort',clear,{once:true});
    setExporting(true);beginExport(ctrl,label);
    try{
      // Keep the encoder in the loaded app: an unsaved draft must still export
      // after a deployment replaces old assets, or when connectivity drops.
      await exportGif({scenario,result,view:v,theme,signal:ctrl.signal,onProgress:p=>updateExport(ctrl,p)});
      if(!ctrl.signal.aborted)notify(label+' downloaded');
    }catch(error){
      if(!ctrl.signal.aborted){
        console.error('GIF export failed',error);
        notify('Could not export the GIF. Please retry.','error');
      }
    }finally{
      ctrl.signal.removeEventListener('abort',clear);clear();
      if(active.current===ctrl){active.current=null;setExporting(false);}
    }
  }
  const clampZoom=n=>setZoom(Math.max(Math.min(.2,viewport/naturalWidth),Math.min(2.5,n)));
  const routeLegend=[];const known=new Set();
  for(const r of committedRoutes){
    const s=r.service;
    const text=s.mission?'DID '+s.mission:s.manualSelection?'Track '+s.fromTrack+' Shuttle · '+s.from+' ↔ '+s.to:'Temporary Shuttle · Track '+s.fromTrack;
    if(!known.has(text)){known.add(text);routeLegend.push({text,color:c[r.color],schematic:!r.path});}
  }
  const primary=committedRoutes.find(r=>r.service.kind==='loop')?.service||committedRoutes[0]?.service;
  const statusLabel={normal:'Normal Service',candidate:'Suggested Option',review:'Review Required',suspended:'Suspended'}[result.status]||'Route Review';
  const planLabel=aspLabel(result);
  const caption=planLabel||titleCase(scenarioName||result.title||'Line 3 Mainline');
  const gap=result.serviceGap;
  const d1Blockage=result.aspNumber===8&&[1,2].every(track=>result.blockedPlatforms?.some(b=>b.station==='3D1'&&Number(b.track)===track));
  const faultTitle=scenario.failedPoints.length?scenario.failedPoints.join(' + ')+' Failure':'';
  const contextLabel=result.manualPreview?[result.movementContext,faultTitle].filter(Boolean).join(' · '):result.proposalPreview?'Track 2 Shuttle Proposal · Review Only':
    [planLabel&&faultTitle,d1Blockage&&'Both tracks at 3D1 blocked'].filter(Boolean).join(' · ')||(!gap&&statusLabel);
  const pannable=view==='full'||zoom>1||(!fitOverview&&scene.width>viewport);
  const context=[contextLabel,pannable&&'Pan to explore'].filter(Boolean).join(' · ');
  const hasPattern=Boolean(result.manualPreview||planLabel||faultTitle||committedRoutes.length>1);
  const originKeys=result.aspNumber===8?scene.areas.filter(a=>a.stations.includes('3D2')).map(a=>a.type.toUpperCase()+a.id):[];
  const proposal=result.shuttleProposal;
  const loopsWithTurnbacks=hasPattern?committedRoutes.filter(({service:s,path})=>path&&s.kind==='loop'&&s.westPoints?.length&&s.eastPoints?.length):[];
  const statusMessage=result.movementFeedback||unresolved.map(r=>(r.service.mission?'DID '+r.service.mission:r.service.label)+' · '+(r.animationReason||result.summary)).join(' ')||(!moving?result.summary:'');
  return <section className={'l3-map'+(expanded?' l3-map-expanded':'')} data-theme={theme}
    data-movement-preview={result.manualPreview || undefined} aria-label="Network Canvas">
    <div className="l3-map-header">
      {missionGlance&&<span className="l3-glance-caption" style={{color:c.glance}} role="status">
        <i/>Preview · {missionGlance.title}{missionGlance.service?' · Dashed Route':' · Unavailable'}
      </span>}
      <div className="l3-tools">
        <div className="l3-tabs" role="group" aria-label="Diagram View">
          {['compact','full'].map(v=><ActionButton key={v} size="sm" variant="ghost" aria-pressed={v===view} className="l3-tab" onClick={()=>changeView(v)}>{v==='compact'?'Compact':'Full Line'}</ActionButton>)}
        </div>
        <IconButton label={expanded?'Exit Expanded View':'Expand Canvas'} className="l3-expand" onClick={()=>setExpanded(!expanded)}>{expanded?<Minimize2 size={14}/>:<Expand size={14}/>}</IconButton>
      </div>
    </div>
    <div className="l3-stage-surround">
      <AspTimer key={scenarioKey + ':' + timerSession} scenarioKey={scenarioKey}/>
      <div className="l3-stage">
        <div className="l3-stage-heading">
          <h2>{result.manualPreview?result.title:planLabel||(independentPreview?'Mission Preview':faultTitle)||(primary?<>{primary.from}<ArrowLeftRight aria-label="to and from"/>{primary.to}</>:'Line 3 Mainline')}</h2>
          {context&&<p>{context}</p>}
          {hasPattern&&committedRoutes.length>0&&<ul className="l3-pattern" aria-label="Services">{committedRoutes.map(({service:s,color})=><li key={s.id}><i style={{background:c[color]}}/>{s.mission?'DID '+s.mission+(s.kind==='shuttle'?' · Track '+s.fromTrack+' Shuttle':''):'Track '+s.fromTrack+' Shuttle'} · {s.from} ↔ {s.to}{s.trainMovementNote?' · Train Movement':''}</li>)}</ul>}
          {originKeys.length>0&&<p>Both 3D2 shuttles are unavailable at 3D2 under {originKeys.join(' and ')}.</p>}
          {result.proposalPreview&&<p>DID 1606 also uses 3E3 PF2. This preview shows only the proposed shuttle.</p>}
        </div>
        <div className="l3-viewport" ref={viewportHost}>
        <div className="l3-scroll" ref={scroll} aria-label="Scrollable Track Map" tabIndex="0"
          onPointerDown={e=>{
            if(!e.target.closest('.l3-point[role="button"], .l3-station-button, .l3-stranded-train')&&e.button===0&&e.pointerType!=='touch'){
              const el=e.currentTarget;
              pan.current={start:e.clientX,y:e.clientY,left:el.scrollLeft,top:el.scrollTop,scale:el.getBoundingClientRect().width/el.offsetWidth};
              el.setPointerCapture(e.pointerId);
            }
          }}
          onPointerMove={e=>{if(pan.current){const p=pan.current;scroll.current.scrollLeft=p.left+(p.start-e.clientX)/p.scale;scroll.current.scrollTop=p.top+(p.y-e.clientY)/p.scale;}}}
          onPointerUp={()=>{pan.current=null;}} onPointerCancel={()=>{pan.current=null;}}>
          <div className="l3-artboard" style={{width}}>
            <Base scene={scene} colors={c} studio onPointClick={readOnly?undefined:onPointClick||onPoint} onStationClick={readOnly?undefined:onStationClick}
              onInterstationContextMenu={readOnly?undefined:openSegmentMenu} onStrandedTrainContextMenu={readOnly?undefined:openMarkerMenu}
              onUpdateStrandedTrainId={readOnly?undefined:onUpdateStrandedTrainId}
              strandedTrainInteraction={readOnly?undefined:trainDrag}/>
            <Playback scene={scene} colors={c} playing={playing&&moving} speed={speed} slider={slider} clock={clock} resetKey={signature}/>
          </div>
        </div>
        </div>
        <div className="l3-stage-controls">
          <div className="l3-playback">
            <ActionButton size="sm" variant="outline" className="l3-play" disabled={!moving} onClick={()=>setPlaying(!playing)} aria-label={playing&&moving?'Pause Animation':'Play Animation'}>{playing&&moving?<Pause size={12} fill="currentColor"/>:<Play size={12} fill="currentColor"/>}{playing&&moving?'Pause':'Play'}</ActionButton>
            <ActionButton variant="plain" type="button" className="l3-speed" disabled={!moving} title="Change Playback Speed" aria-label={'Playback speed '+speed+' times. Change speed'} onClick={()=>setSpeed(speed===1?2:speed===2?.5:1)}>{speed}×</ActionButton>
            <input className="l3-scrub" aria-label="Animation Position" disabled={!moving} type="range" min="0" max="1000" defaultValue="0" ref={slider} onInput={e=>{clock.current=Number(e.currentTarget.value)/1000;e.currentTarget.dispatchEvent(new Event('l3-scrub'));}}/>
          </div>
          <div className="l3-zoom">
            <IconButton label="Zoom Out" onClick={()=>clampZoom(zoom-.25)}><Minus size={13}/></IconButton><span>{Math.round(zoom*100)}%</span>
            <IconButton label="Zoom In" disabled={zoom>=2.5} onClick={()=>clampZoom(zoom+.25)}><Plus size={13}/></IconButton>
            <IconButton label="Fit Diagram" onClick={()=>{setZoom(fittedWidth/naturalWidth);scroll.current.scrollTo(0,0);}}><Focus size={14}/></IconButton>
          </div>
          <div className="l3-scenario-actions" role="group" aria-label="Diagram Scenario Actions">
            <span className="l3-scenario-mode" role="status">{viewMode&&<LockKeyhole size={11} aria-hidden/>}{viewMode?'View Mode':showEditAction?'Edit Mode':'Working Copy'}</span>
            {!viewMode&&showEditAction&&<IconButton label="Edit Scenario" aria-pressed={!readOnly} onClick={()=>{setExpanded(false);onEditScenario?.();}}><Pencil size={15} aria-hidden/></IconButton>}
            {!viewMode&&<IconButton label="Save Scenario" disabled={readOnly||scenarioSaved} onClick={()=>{setExpanded(false);onSaveScenario?.();}}><Save size={15} aria-hidden/></IconButton>}
          </div>
          <p className="l3-dashboard-title">RIYADH METRO LINE 3 ALTERNATIVE SERVICE PLAN</p>
        </div>
      </div>
    </div>
    <div className="l3-map-footer">
      <div className="l3-scene-summary"><strong>{caption}</strong><div className="l3-legend">
        {routeLegend.map(r=><span key={r.text}><i style={{background:r.color}}/>{r.text}{r.schematic?' · Schematic':''}</span>)}
        {!routeLegend.length&&!scene.strandedTrains.length&&<span><i style={{background:c.rail}}/>Infrastructure Only</span>}
        {scene.strandedTrains.length>0&&<span><i style={{background:c.fail}}/>Stranded Train{scene.strandedTrains.length>1?'s':''}</span>}
        {(scenario.ra.length>0||scenario.tp.length>0)&&<span><i style={{background:c.strip}}/>Protection</span>}
      </div>{loopsWithTurnbacks.map(({service:s})=><p key={s.id} className="l3-turnbacks">{loopsWithTurnbacks.length>1&&'DID '+s.mission+' · '}{s.from} {s.westPoints.includes('P09')?'pocket':'turnback'} {s.westPoints.join(' → ')} · {s.to} turnback {s.eastPoints.join(' → ')}</p>)}</div>
      <div className="l3-export-wrap" ref={dropdown}>
        <ActionButton ref={trigger} size="sm" variant="outline" className="l3-download" aria-expanded={menu} aria-controls={id+'-export'} aria-label="Download GIF" title={hasAnimation?'Download the complete animation':'This scenario has no train movement or animated alerts'} disabled={exporting||!hasAnimation} onClick={()=>setMenu(!menu)}>
          {exporting?<LoaderCircle size={14} className="l3-spin"/>:<Download size={14}/>}<span>{exporting?'Exporting…':'Download GIF'}</span><ChevronDown size={12}/>
        </ActionButton>
        <AnimatePresence>{menu&&<motion.div className="l3-export-menu" id={id+'-export'} aria-label="Download Diagram"
          initial={reduceMotion?false:{opacity:0,y:4}} animate={{opacity:1,y:0}}
          exit={{opacity:0,y:reduceMotion?0:4,pointerEvents:'none'}} transition={{duration:reduceMotion?0:0.14,ease:EASE_OUT}}>
          <small>Download Looping Animation</small>
          {['compact','full'].map(v=><ActionButton variant="plain" type="button" key={v} onClick={()=>download(v)}><Download size={15}/><span>{v==='full'?'Full-Line GIF':'Compact GIF'}<em>{v==='full'?'Entire mainline':'Selected stations and turnbacks'}</em></span></ActionButton>)}
        </motion.div>}</AnimatePresence>
      </div>
    </div>
    {statusMessage&&<div className="l3-feedback" aria-live="polite">{statusMessage}</div>}
    {proposal&&<div className="alt-preview">
      <span>{proposal.status==='candidate'?'Track 2 · 3D2 PF2 ↔ 3E3 PF2':('3E3 Track 2 proposal unavailable. '+proposal.reason)}</span>
      {proposal.status==='candidate'&&<ActionButton size="sm" variant="ghost" onClick={()=>onPreview(proposal.service)}>Review 3E3 Proposal</ActionButton>}
    </div>}
    {(independentPreview||previewOffer)&&<div className="alt-preview">
      <span>{result.proposalPreview?'3E3 Track 2 Proposal':independentPreview?(independentPreview.mission?'DID '+independentPreview.mission:independentPreview.label):'Mission Preview'}</span>
      {independentPreview?<ActionButton size="sm" variant="ghost" onClick={onReturn}>Return to Service Pattern</ActionButton>:
        <ActionButton size="sm" variant="ghost" onClick={()=>onPreview(previewOffer.service)}>Preview DID {previewOffer.mission}</ActionButton>}
    </div>}
    {trainMenu&&<StrandedTrainMenu key={trainMenu.marker?.id||JSON.stringify(trainMenu.location)} menu={trainMenu} placement={trainMenu.marker?{allowed:true}:strandedTrainPlacement(scene,trainMenu.location)} onUpdateId={onUpdateStrandedTrainId} onClose={closeTrainMenu} onAdd={onAddStrandedTrain} onRemove={onRemoveStrandedTrain}/>}
  </section>;
}
