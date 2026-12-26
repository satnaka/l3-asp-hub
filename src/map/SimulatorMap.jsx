import React, { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { BorderBeam } from 'border-beam';
import LiquidGlass from 'liquid-glass-react';
import { EASE_OUT } from '../components/beui/lib/ease';
import { Check, Download, Expand, LoaderCircle, LockKeyhole, Minimize2, Pause, Pencil, Play, Plus, Redo2, RotateCcw, Save, Tags, TrainFront, Trash2, Undo2, X } from 'lucide-react';
import { ActionButton, Tip } from '../components/ProUI';
import { useNotifications } from '../components/NotificationIsland';
import TriggerProtectionPicker from '../components/TriggerProtectionPicker.jsx';
import { AlternativeTriggerMenu } from '../components/AlternativeTriggerMenu';
import { ScenarioActionButton } from '../components/ScenarioActionButton';
import { ScenarioTourMenu } from '../components/ScenarioTour';
import { conditionKey, triggerSummary } from '../domain/scenarioTriggers.js';
import { titleCase } from '../titleCase.js';
import { HEIGHT, buildScene, colorsFor, routePose, strandedTrainPlacement, strandedTrainLocationInSegment } from './geometry.js';
import { TrackDrawing, MovingTrains } from './TrackDrawing.jsx';
import { CopyViewLink } from './CopyViewLink.jsx';
import { AspTimer } from './AspTimer.jsx';
import { AspInsights } from './AspInsights.jsx';
import { ConditionAspLookup } from '../components/ConditionAspLookup.jsx';
import { MissionRouteUsage } from '../components/MissionRouteUsage.jsx';
import { conditionLabels } from '../domain/aspInsights.js';
import { ActiveConditions } from './ActiveConditions.jsx';
import { StrandedTrainMenu } from './StrandedTrainMenu.jsx';
import { useStrandedTrainDrag } from './useStrandedTrainDrag.js';
import { canvasViewport, viewportAnchor, viewportPosition, zoomPosition } from './viewport.js';
import { exportGif } from './exportGif.jsx';
import './map.css';
import { Declutter, useDisplayPreferences } from './Declutter.jsx';
import { JourneyPicker, JourneySummary, StationMetrics } from './StationMetrics.jsx';
import { platformJourney } from './stationMetrics.js';
import { useDiagramZoom } from './useDiagramZoom.js';
import { FleetOverlay } from './FleetOverlay.jsx';
import { FleetPanel } from './FleetPanel.jsx';
import { moveFleetTrain, planFleet } from './fleetPlanning.js';

const Base = memo(TrackDrawing);
const exportLayouts=[
  {view:'compact',label:'Compact GIF',description:'Stations and turnbacks'},
  {view:'full',label:'Full Line GIF',description:'Full line in one row'},
];

function IconButton({label,children,...props}) {
  return <Tip label={label}><ActionButton variant="ghost" size="icon" aria-label={label} title={label} {...props}>{children}</ActionButton></Tip>;
}

function SavedTriggerStrip({scenario,authoring,busy,headingRef}) {
  const conditions=conditionLabels(scenario);
  const message=authoring.summary!==triggerSummary(scenario)?authoring.summary:'';
  return <div className="l3-saved-trigger">
    <h2 ref={headingRef} tabIndex={-1}>{authoring.directAction==='edit'
      ? <>Edit trigger for <strong>{authoring.directTargetName}</strong></>
      : <>Also suggest <strong>{authoring.directTargetName}</strong> when…</>}</h2>
    <div className="l3-trigger-conditions" role="status" aria-live="polite" aria-atomic="true">
      {conditions.map(label=><span className="l3-trigger-chip" key={label}>{label}</span>)}
      {!conditions.length&&!message&&<span>Select points, platforms, RA or TP.</span>}
      {message&&<span className="l3-trigger-message">{message}</span>}
    </div>
    <fieldset className="l3-trigger-actions" aria-label="Alternative trigger" disabled={busy}>
      <TriggerProtectionPicker scenario={scenario} onToggle={authoring.onToggleArea}/>
      <IconButton label="Cancel trigger" onClick={authoring.onCancel}><X size={15} aria-hidden/></IconButton>
      <ScenarioActionButton action="save-trigger" size="sm" className="l3-trigger-apply" disabled={!authoring.canApply} onClick={authoring.onApply}>
        {busy?<LoaderCircle size={14} className="l3-spin" aria-hidden/>:<Check size={14} aria-hidden/>}{busy?'Saving…':'Save trigger'}
      </ScenarioActionButton>
    </fieldset>
  </div>;
}

function EditableScenarioTitle({heading,editor}) {
  const [draft,setDraft]=useState(null);
  const input=useRef(null),button=useRef(null),submitting=useRef(false),sourceSuggestion=useRef(null);
  const editing=draft!==null;
  useLayoutEffect(()=>{
    if(editing){input.current.focus({preventScroll:true});input.current.select();}
  },[editing]);

  function close(returnFocus){
    sourceSuggestion.current=null;
    setDraft(null);
    if(returnFocus)requestAnimationFrame(()=>button.current?.focus({preventScroll:true}));
  }
  async function submit(event){
    event.preventDefault();
    const value=draft.trim();
    if(!value||editor.saving||submitting.current)return;
    submitting.current=true;
    try {
      if(await editor.onSave(value,sourceSuggestion.current))close(true);
    } finally {
      submitting.current=false;
    }
  }
  if(!editing&&!editor.available)return <h2>{heading}</h2>;
  if(!editing)return <h2 aria-label={heading}>
    <button type="button" ref={button} className="l3-title-button" aria-label="Rename scenario title"
      disabled={editor.saving} onClick={()=>{
        // The library may refresh and select another match while the user types.
        sourceSuggestion.current=editor.sourceSuggestion;
        setDraft(editor.value);
      }}><span>{heading}</span><Pencil aria-hidden/></button>
  </h2>;
  return <form className="l3-title-form" aria-busy={editor.saving} onSubmit={submit}
    onKeyDown={event=>{
      if(event.nativeEvent.isComposing||submitting.current)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}
    }}
    onBlur={event=>{
      if(submitting.current||event.currentTarget.contains(event.relatedTarget))return;
      if(!sourceSuggestion.current&&draft.trim()&&draft.trim()!==editor.value)editor.onBlur?.(draft.trim());
      close(false);
    }}>
    <input aria-label="Scenario title" ref={input} maxLength={90} required pattern=".*\S.*"
      enterKeyHint="done" readOnly={editor.saving} value={draft} onChange={event=>setDraft(event.target.value)} />
    <button type="submit" aria-label="Save scenario title" disabled={editor.saving} onPointerDown={event=>event.preventDefault()}><Check size={16} aria-hidden/></button>
    <button type="button" aria-label="Cancel rename" disabled={editor.saving} onPointerDown={event=>event.preventDefault()}
      onClick={()=>close(true)}><X size={16} aria-hidden/></button>
  </form>;
}

function Playback({scene,colors,playing,speed,slider,clock,resetKey,showTrainMarkers}) {
  const wrap=useRef(null),live=useRef(null),previousKey=useRef(null);
  const moving=scene.routes.some(r=>r.path&&!r.service.glance);
  const paint=useCallback(()=>{
    const current=live.current;if(!current)return;
    for(let i=0;i<current.routes.length;i++){
      const p=routePose(current.routes[i],clock.current);
      const car=current.cars[i];if(!car)continue;
      if(p.visible===false){
        if(!car.hasAttribute('display'))car.setAttribute('display','none');
      }else{
        if(car.hasAttribute('display'))car.removeAttribute('display');
        car.setAttribute('transform','translate('+p.x+' '+p.y+')');
        // Only the car body turns. Its identifying badge stays upright on every track.
        const rotation='rotate('+p.angle+')',body=current.bodies[i];
        if(body.getAttribute('transform')!==rotation)body.setAttribute('transform',rotation);
      }
    }
    if(slider.current)slider.current.value=String(Math.round(clock.current*1000));
  },[clock,slider]);
  // Commit the new track geometry and its train positions before the same paint.
  // Hover previews and resizes update this snapshot without restarting playback.
  useLayoutEffect(()=>{
    if(previousKey.current!==resetKey){clock.current=0;previousKey.current=resetKey;}
    const cars=[...wrap.current.querySelectorAll('.l3-moving > g')];
    live.current={routes:scene.routes.filter(r=>r.path&&!r.service.glance),cars,
      bodies:cars.map(car=>car.querySelector('[data-car-body]')),cycleSeconds:scene.cycleSeconds};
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
  return <div ref={wrap} className="l3-motion-layer"><MovingTrains scene={scene} colors={colors} phase={clock.current} showTrainMarkers={showTrainMarkers}/></div>;
}

export function SimulatorMap({viewerId,touring=false,scenario,scenarioKey,timerSession,workspaceSession=timerSession,result,onPointClick,onPoint,onStationClick,onAddStrandedTrain,onRemoveStrandedTrain,onMoveStrandedTrain,onUpdateStrandedTrainId,theme='light',view:outerView,onViewChange,scenarioName,titleOverride,titleEditor,
  canUndo=false,canRedo=false,onUndo,onRedo,onConditionsChange,onStartTour,shareCamera,onCreateViewLink,showTrainMarkers=false,onTrainMarkersChange,
  insightTrigger,areaTrigger,matchedMissionRoutes,routeUsage,conditionLookup,unavailableMovements=[],previewChanges,independentPreview,onReturn,onModifyPreview,onExitAspPreview,suggestions,suggestionId,onSuggestionChange,missionGlance,areaPreview,onEditScenario,onSaveScenario,scenarioSaved=false,readOnly=false,viewMode=readOnly,showEditAction=true,
  exploring=false,onResetExploration,triggerAuthoring,onReuseLineup,planner,setPlanner}) {
  const reduceMotion=useReducedMotion();
  const toolbarRef=useRef(null);
  const activeViewButton=useRef(null);
  const capturing=Boolean(triggerAuthoring?.active);
  const directTargetName=triggerAuthoring?.directTargetName;
  const [display,changeDisplay]=useDisplayPreferences(viewerId);
  // A measurement belongs to the current viewer, never to the scenario.
  const {trip,period,profiles}=planner;
  const setTrip=next=>setPlanner(prev=>({...prev,trip:next}));
  const fleetActive=planner.enabled&&!capturing&&!touring;
  const profile=profiles[period];
  const updateProfile=change=>setPlanner(prev=>({...prev,profiles:{...prev.profiles,[period]:change(prev.profiles[period])}}));
  const selectTrain=id=>updateProfile(p=>({...p,selectedId:id}));
  const moveTrain=(id,track,position)=>updateProfile(p=>moveFleetTrain(p,id,track,position));
  const [fleetTool,setFleetTool]=useState(null);
  const [showPositions,setShowPositions]=useState(false);
  const positioning=fleetActive&&showPositions;
  const fleetButton=useRef(null);
  function togglePositions(enabled){
    setShowPositions(enabled);
    setFleetTool(enabled?'positions':null);
  }
  function showFleet(enabled){
    togglePositions(false);
    setPlanner(prev=>({...prev,enabled}));
  }
  const journey=display.metrics && platformJourney(trip);
  // Authoring and guided tours require their own tools. Never overwrite the user's preference.
  const hideControls=capturing?Boolean(directTargetName):!display.controls&&!touring;
  const [localView,setView]=useState(shareCamera?.view??'compact'),[triggerView,setTriggerView]=useState('full');
  const view=capturing?triggerView:positioning?'full':outerView||localView;
  const trainReadOnly=readOnly||capturing;
  const addTriggerButton=useRef(null),triggerHeading=useRef(null),wasCapturing=useRef(false),savedViewport=useRef(null);
  const manageTriggerButton=useRef(null),returnToManage=useRef(false);
  const [playing,setPlaying]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [speed,setSpeed]=useState(1);
  const [workspaceZoom,setWorkspaceZoom]=useState(shareCamera?.zoom??1),[captureZoom,setCaptureZoom]=useState(1);
  const [workspaceScale,setWorkspaceScale]=useState(shareCamera?.scale??null),[captureScale,setCaptureScale]=useState(1);
  const [fleetZoom,setFleetZoom]=useState(1),[fleetScale,setFleetScale]=useState(null);
  const [zoom,setZoom]=capturing?[captureZoom,setCaptureZoom]:positioning?[fleetZoom,setFleetZoom]:[workspaceZoom,setWorkspaceZoom];
  const [fixedScale,setFixedScale]=capturing?[captureScale,setCaptureScale]:positioning?[fleetScale,setFleetScale]:[workspaceScale,setWorkspaceScale];
  const [{width:viewport,height:viewportHeight},setViewport]=useState({width:900,height:HEIGHT});
  const [expanded,setExpanded]=useState(false),[menu,setMenu]=useState(false),[exporting,setExporting]=useState(false);
  const [trainMenu,setTrainMenu]=useState(null),trainMenuTarget=useRef(null);
  const {notify,beginExport,updateExport,endExport}=useNotifications();
  const viewportHost=useRef(null),scroll=useRef(null),dropdown=useRef(null),trigger=useRef(null),active=useRef(null),slider=useRef(null),clock=useRef(0),pan=useRef(null);
  const viewportSnapshot=useRef(null),viewportSession=useRef(workspaceSession),beforeCommandPreview=useRef(null);
  const pendingSharedAnchor=useRef(shareCamera?.anchor),measuredViewport=useRef(false);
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
  const allocation=useMemo(()=>{
    if(!fleetActive)return null;
    const blocks=positioning?Array.from(scene.outages,key=>{
      const [station,track]=key.split('-');
      return {station,track};
    }):[];
    return planFleet(profile,result.services,blocks,scene.areas,trip,positioning);
  },[fleetActive,positioning,profile,result.services,scene,trip]);
  const openTrainMenu=useCallback((event,item,marker=false)=>{
    if(trainReadOnly)return;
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
  },[trainReadOnly,scene]);
  const openSegmentMenu=useCallback((event,segment)=>openTrainMenu(event,segment),[openTrainMenu]);
  const openMarkerMenu=useCallback((event,marker)=>openTrainMenu(event,marker,true),[openTrainMenu]);
  const trainDrag=useStrandedTrainDrag({scene,scroll,readOnly:trainReadOnly,onMove:onMoveStrandedTrain});
  const c=useMemo(()=>colorsFor(theme,scene.routes),[theme,scene.routes]);
  const committedRoutes=scene.routes.filter(r=>!r.service.glance);
  const moving=committedRoutes.some(r=>r.path);
  const hasAnimation=moving||scene.alerts.length>0||scene.areas.length>0;
  // Fit a newly opened scenario in both dimensions. Once users navigate, keep
  // the drawing scale and infrastructure anchor through edits, previews and
  // Compact / Full Line switches until the user resets zoom or opens a new workspace.
  const metricsHeight=display.metrics?76:0;
  // Show both terminals on desktop. Narrow panes can pan across touch-sized markers.
  const fittedWidth=positioning?(viewport<820?1260:viewport):
    Math.min(viewport,Math.max(1,viewportHeight-metricsHeight)*scene.width/HEIGHT);
  const width=Math.max(1,Math.floor((fixedScale===null?fittedWidth:scene.width*fixedScale*zoom)+1e-7));
  function preserveScale(){
    setFixedScale(current=>current??width/scene.width/zoom);
  }
  function setDisplay(next){
    if(display.timer!==next.timer||display.controls!==next.controls)preserveScale();
    changeDisplay(next);
  }
  function zoomDiagram(next){
    preserveScale();
    setZoom(next);
  }
  function togglePlayback(){if(moving)setPlaying(value=>!value);}
  const {focus:zoomFocus,hint:zoomHint}=useDiagramZoom(scroll,{
    zoom,onZoom:zoomDiagram,onFit:fitDiagram,onPlay:capturing||positioning?null:togglePlayback,
  });
  function fitDiagram(){
    viewportSnapshot.current=null;setFixedScale(null);setZoom(1);scroll.current?.scrollTo(0,0);
  }
  function rememberViewport(){
    const el=scroll.current,snapshot=viewportSnapshot.current;
    if(el&&snapshot){snapshot.left=el.scrollLeft;snapshot.top=el.scrollTop;}
  }
  function revealTrain(id){
    // Scroll only the inner map. Keep the user's editor and sector row in view.
    requestAnimationFrame(()=>{
      const host=scroll.current;
      const marker=host?.querySelector('[data-fleet-id="'+id+'"]');
      if(!marker)return;
      const bounds=host.getBoundingClientRect(),target=marker.getBoundingClientRect();
      if(target.left<bounds.left||target.right>bounds.right)
        host.scrollLeft+=((target.left+target.right-bounds.left-bounds.right)/2)*host.offsetWidth/bounds.width;
    });
  }
  useLayoutEffect(()=>{
    const el=scroll.current;if(!el)return;
    const opened=viewportSession.current!==workspaceSession;
    viewportSession.current=workspaceSession;
    if(opened){
      beforeCommandPreview.current=null;viewportSnapshot.current=null;setFixedScale(null);setZoom(1);el.scrollTo(0,0);
    }
    const next={scene,width,clientWidth:el.clientWidth,clientHeight:Math.max(1,el.clientHeight-metricsHeight),left:0,top:0};
    const previous=wasCapturing.current&&!capturing?savedViewport.current:viewportSnapshot.current;
    const focus=zoomFocus.current;
    zoomFocus.current=null;
    if(focus&&!opened){
      el.scrollTo(zoomPosition(focus,next));
    }else if(pendingSharedAnchor.current&&measuredViewport.current&&!opened){
      el.scrollTo(viewportPosition(pendingSharedAnchor.current,next));
      pendingSharedAnchor.current=null;
    }else if(!opened&&scene.commandPreview){
      if(!beforeCommandPreview.current&&previous)beforeCommandPreview.current=viewportAnchor(previous);
      el.scrollTo(viewportPosition({location:scene.commandPreview.location,y:HEIGHT/2},next));
    }else if(beforeCommandPreview.current){
      el.scrollTo(viewportPosition(beforeCommandPreview.current,next));
      beforeCommandPreview.current=null;
    }else if(!opened&&fixedScale!==null&&previous){
      const position=viewportPosition(viewportAnchor(previous),next);
      el.scrollTo(position);
    }else if(fixedScale===null)el.scrollTo(0,0);
    viewportSnapshot.current={...next,left:el.scrollLeft,top:el.scrollTop};
  },[scene,width,fixedScale,zoom,workspaceSession,view,viewport,viewportHeight,capturing,metricsHeight]);
  const previousKey=useRef('');
  const signature=JSON.stringify([scenario,result.services.map(s=>[s.id,s.animation])]);
  useEffect(()=>{
    if(previousKey.current!==signature){active.current?.abort();setMenu(false);}
    previousKey.current=signature;
  },[signature]);
  useEffect(()=>{closeTrainMenu();},[signature,view,zoom,expanded,trainReadOnly,closeTrainMenu]);
  useLayoutEffect(()=>{
    if(capturing)(triggerHeading.current??scroll.current)?.focus({preventScroll:true});
    else if(wasCapturing.current){
      const returnButton=returnToManage.current&&manageTriggerButton.current||addTriggerButton.current;
      returnButton?.focus({preventScroll:true});
      returnToManage.current=false;
    }
    wasCapturing.current=capturing;
  },[capturing]);
  useLayoutEffect(()=>{
    const host=viewportHost.current;if(!host)return;
    let frame=0;
    function resize(){
      // The outer slot never changes size when the inner scrollbars appear.
      // Stable vertical gutters also give us the native horizontal bar's size.
      const el=scroll.current,style=getComputedStyle(host);
      const gutter=Math.max(0,el.offsetWidth-el.clientWidth);
      const next=canvasViewport(parseFloat(style.width),parseFloat(style.height),gutter);
      if(next)measuredViewport.current=true;
      if(next)setViewport(previous=>previous.width===next.width&&previous.height===next.height?previous:next);
    }
    const obs=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(resize);});
    obs.observe(host);resize();
    return ()=>{cancelAnimationFrame(frame);obs.disconnect();};
  },[]);
  useEffect(()=>()=>{active.current?.abort();},[]);
  useEffect(()=>{
    function click(e){if(dropdown.current&&!dropdown.current.contains(e.target))setMenu(false);}
    function key(e){if(e.key==='Escape'&&!e.defaultPrevented){if(menu){setMenu(false);trigger.current?.focus();}else if(expanded)setExpanded(false);}}
    document.addEventListener('pointerdown',click);document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',click);document.removeEventListener('keydown',key);};
  },[menu,expanded]);
  useEffect(()=>{if(!expanded)return;const before=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=before;};},[expanded]);
  function changeView(v){
    if(v===view)return;
    if(positioning)togglePositions(false);
    if(capturing)setTriggerView(v);
    else {setView(v);onViewChange?.(v);}
  }
  function startTrigger(start){
    // The full schematic needs its native scale for touchable point and platform targets.
    savedViewport.current=viewportSnapshot.current&&{...viewportSnapshot.current};
    setCaptureScale(1);setCaptureZoom(1);
    setMenu(false);setTriggerView('full');start();
  }
  async function download({view:v,label}) {
    active.current?.abort();setMenu(false);
    const ctrl=new AbortController();active.current=ctrl;
    const clear=()=>endExport(ctrl);
    ctrl.signal.addEventListener('abort',clear,{once:true});
    setExporting(true);beginExport(ctrl,label);
    try{
      // Keep the encoder in the loaded app: an unsaved draft must still export
      // after a deployment replaces old assets, or when connectivity drops.
      await exportGif({scenario,result,titleOverride,view:v,theme,showTrainMarkers,signal:ctrl.signal,onProgress:p=>updateExport(ctrl,p)});
      if(!ctrl.signal.aborted)notify(label+' downloaded');
    }catch(error){
      if(!ctrl.signal.aborted){
        console.error(label+' export failed',error);
        notify('Could not export the GIF. Please retry.','error');
      }
    }finally{
      ctrl.signal.removeEventListener('abort',clear);clear();
      if(active.current===ctrl){active.current=null;setExporting(false);}
    }
  }
  const primary=committedRoutes.find(r=>r.service.kind==='loop')?.service||committedRoutes[0]?.service;
  const statusLabel={normal:'Normal Service',candidate:'Suggested Option',review:'Review Required',suspended:'Suspended'}[result.status]||'Route Review';
  const heading=(titleOverride??(result.manualPreview?result.title:primary?primary.from+' ↔ '+primary.to:titleCase(scenarioName||result.title||'Line 3 Mainline'))).toUpperCase();
  function createViewLink(){
    const current=viewportSnapshot.current;
    const anchor=fixedScale!==null&&current?viewportAnchor({...current,left:scroll.current.scrollLeft,top:scroll.current.scrollTop}):null;
    // Keep the same location even when the recipient opens a narrower canvas.
    const camera={view,zoom,scale:fixedScale,showTrainMarkers,
      anchor:anchor?{location:Math.round(anchor.location*100)/100,y:Math.max(0,Math.min(HEIGHT,Math.round(anchor.y*100)/100))}:null};
    return onCreateViewLink({heading,context,camera});
  }
  const context=result.manualPreview?result.movementContext:statusLabel.toUpperCase()!==heading?statusLabel:'';
  const loopsWithTurnbacks=committedRoutes.filter(({service:s,path})=>path&&s.kind==='loop'&&s.westPoints?.length&&s.eastPoints?.length);
  const viewingTriggerTarget=triggerAuthoring?.viewingTarget;
  const triggerInToolbar=viewingTriggerTarget&&viewport>680&&!hideControls;
  const savedTriggerButton=showEditAction&&!onReuseLineup&&directTargetName&&<ScenarioActionButton action="add-trigger" size="sm"
    variant={viewingTriggerTarget&&!triggerInToolbar?'outline':'ghost'} ref={addTriggerButton}
    className={triggerInToolbar?'l3-trigger-start':'l3-preview-action l3-saved-trigger-start'}
    aria-label={'Add trigger to '+directTargetName} disabled={readOnly} onClick={()=>startTrigger(triggerAuthoring.onStartDirect)}>
    <Plus size={13} aria-hidden/><span>{viewingTriggerTarget?'Add trigger':'Add trigger to '+directTargetName}</span>
  </ScenarioActionButton>;
  const historyActions=!capturing&&(onUndo||onRedo)&&(!hideControls||canUndo||canRedo)&&
    <div className="l3-history" role="group" aria-label="Scenario History">
      {[[Undo2,'Undo',canUndo,onUndo],[Redo2,'Redo',canRedo,onRedo]].map(([Icon,label,enabled,run])=>
        hideControls
          ?<button key={label} type="button" className="l3-display-option" disabled={!enabled} onClick={run}><Icon size={15}/>{label}</button>
          :<IconButton key={label} label={label} disabled={!enabled} onClick={run}><Icon size={14}/></IconButton>)}
    </div>;
  const editActions=!capturing&&(showEditAction||exploring)&&<div className="l3-scenario-actions" role="group" aria-label="Diagram Scenario Actions">
    <span className="l3-scenario-mode" role="status">{viewMode&&!exploring&&<LockKeyhole size={11} aria-hidden/>}{exploring?'Exploring':viewMode?'View Mode':'Edit Mode'}</span>
    {exploring&&<IconButton label="Return to Saved Scenario" onClick={onResetExploration}><RotateCcw size={15} aria-hidden/></IconButton>}
    {showEditAction&&viewMode&&<IconButton label="Edit Scenario" onClick={()=>{setExpanded(false);onEditScenario?.();}}><Pencil size={15} aria-hidden/></IconButton>}
    {triggerInToolbar&&savedTriggerButton}
    {showEditAction&&!viewMode&&triggerAuthoring?.canStart&&triggerAuthoring.canStartDraft&&!directTargetName&&<ActionButton size="sm" variant="ghost" ref={addTriggerButton} className="l3-trigger-start"
      aria-label="Add Alternative Trigger" onClick={()=>startTrigger(triggerAuthoring.onStart)}>
      <Plus size={13} aria-hidden/><span>Trigger</span>
    </ActionButton>}
    {showEditAction&&!viewMode&&<ScenarioActionButton action="save-scenario" variant="ghost" size="icon" aria-label="Save Scenario" disabled={readOnly||scenarioSaved} onClick={()=>{setExpanded(false);onSaveScenario?.();}}><Save size={15} aria-hidden/></ScenarioActionButton>}
  </div>;
  return <section className={'l3-map'+(expanded?' l3-map-expanded':'')} data-theme={theme} data-fleet={fleetActive||undefined} data-positioning={positioning||undefined}
    data-movement-preview={result.manualPreview || undefined} aria-label="Network Canvas">
    <div className="l3-map-header">
      {missionGlance&&<span className="l3-glance-caption" style={{color:c.glance}} role="status">
        <i/>Preview · {missionGlance.title}{missionGlance.service?' · Dashed Route':' · Unavailable'}
      </span>}
      <div className="l3-tools">
        {!capturing&&!touring&&<>
          <Tip label={fleetActive?'Hide Fleet & Headway':'Show Fleet & Headway'} side="bottom">
            <ActionButton ref={fleetButton} variant="ghost" size="sm" className="l3-fleet-toggle"
              aria-label="Fleet & Headway" aria-pressed={fleetActive} aria-controls={fleetActive?id+'-fleet':undefined}
              onClick={()=>showFleet(!fleetActive)}>
              <TrainFront size={15} aria-hidden/><span>Fleet &amp; Headway</span>
            </ActionButton>
          </Tip>
          <Declutter display={display} onChange={setDisplay}
            journeyPicker={<JourneyPicker trip={trip} onChange={setTrip} journey={journey}/>}
            playing={playing&&moving} moving={moving} onPlay={positioning?null:togglePlayback}>
            {historyActions}{editActions}
          </Declutter>
        </>}
        {onConditionsChange&&<ActiveConditions scenario={scenario} onChange={onConditionsChange}
          readOnly={readOnly} returnFocus={activeViewButton}/>}
        {onTrainMarkersChange&&<Tip label="Train markers on diagram and GIF" side="bottom">
          <ActionButton variant="ghost" size="icon" className="bar-tool l3-marker-toggle" aria-label="Train markers" aria-pressed={showTrainMarkers}
            onClick={()=>onTrainMarkersChange(!showTrainMarkers)}><Tags size={15} aria-hidden/></ActionButton>
        </Tip>}
        {onStartTour&&<ScenarioTourMenu onStart={kind=>{
          if(kind==='create')setExpanded(false);
          onStartTour(kind);
        }}/>}
        <div className="l3-tabs" role="group" aria-label="Diagram View">
          {['compact','full'].map(v=><ActionButton key={v} ref={v===view?activeViewButton:null} size="sm" variant="ghost" aria-pressed={v===view} className="l3-tab" title={positioning&&v==='compact'?'Hide positions and return to Compact':undefined} onClick={()=>changeView(v)}>{v==='compact'?'Compact':'Full Line'}</ActionButton>)}
        </div>
        {!capturing&&<div className="l3-export-wrap" ref={dropdown}>
          {onCreateViewLink&&<CopyViewLink getLink={createViewLink} notify={notify}/>}
          <ActionButton ref={trigger} size="icon" variant="outline" className="l3-download" aria-expanded={menu} aria-controls={id+'-export'} aria-label={exporting?'Exporting GIF':'Download GIF'} aria-busy={exporting} title={hasAnimation?'Download GIF':'This scenario has no train movement or animated alerts'} disabled={exporting||!hasAnimation} onClick={()=>setMenu(!menu)}>
            {exporting?<LoaderCircle size={14} className="l3-spin" aria-hidden/>:<Download size={15} aria-hidden/>}
          </ActionButton>
          <AnimatePresence>{menu&&<motion.div className="l3-export-menu" id={id+'-export'} aria-label="Download GIF"
            initial={reduceMotion?false:{opacity:0,y:4}} animate={{opacity:1,y:0}}
            exit={{opacity:0,y:reduceMotion?0:4,pointerEvents:'none'}} transition={{duration:reduceMotion?0:0.14,ease:EASE_OUT}}>
            {exportLayouts.map(layout=><ActionButton variant="plain" type="button" key={layout.view} onClick={()=>download(layout)}>
              <Download size={15} aria-hidden/><span>{layout.label}<em>{layout.description}</em></span>
            </ActionButton>)}
          </motion.div>}</AnimatePresence>
        </div>}
        <IconButton label={expanded?'Exit Expanded View':'Expand Canvas'} className="l3-expand" onClick={()=>setExpanded(!expanded)}>{expanded?<Minimize2 size={14}/>:<Expand size={14}/>}</IconButton>
      </div>
    </div>
    <div className="l3-stage-surround" data-timer={display.timer} data-controls={!hideControls}>
      <AspTimer key={scenarioKey + ':' + timerSession} scenarioKey={scenarioKey}/>
      <div className="l3-stage" data-capturing={capturing||undefined} onKeyDown={event=>{
        if(capturing&&event.key==='Escape'&&!event.target.closest('select')){
          event.preventDefault();event.stopPropagation();
          if(!readOnly)triggerAuthoring.onCancel();
        }
      }}>
        <div className="l3-stage-heading">
          {capturing&&directTargetName&&<SavedTriggerStrip scenario={scenario} authoring={triggerAuthoring} busy={readOnly} headingRef={triggerHeading}/>}
          {capturing&&!directTargetName&&<div className="l3-trigger-heading">
            <h2>ALTERNATIVE TRIGGER</h2>
            <p className="l3-trigger-selection" role="status">{triggerAuthoring.summary}</p>
          </div>}
          {capturing&&conditionLookup&&<ConditionAspLookup {...conditionLookup}/>}
          {!capturing&&<>
          {titleEditor?<EditableScenarioTitle key={workspaceSession} heading={heading} editor={titleEditor}/>:<h2>{heading}</h2>}
          <div className="l3-heading-context">
          {suggestions?.length>1?<label className="l3-suggestion-picker">
            <span>{areaTrigger?'Suggested by area':'Suggested ASP'}</span>
            <select aria-label="Suggested ASP" value={suggestionId} onChange={event=>onSuggestionChange(event.target.value)}>
              {suggestions.map((record,index)=><option value={record.id} key={record.id}>{index+1} of {suggestions.length} · {record.name}</option>)}
            </select>
          </label>:context&&<p>{context}</p>}
          {suggestions?.length>1&&areaTrigger&&unavailableMovements.length>0&&<p>{context}</p>}
          {conditionLookup&&<ConditionAspLookup {...conditionLookup}/>}
          {routeUsage&&<MissionRouteUsage {...routeUsage}/>}
          <AspInsights trigger={insightTrigger} areaTrigger={areaTrigger} scenario={scenario} matchedMissionRoutes={matchedMissionRoutes} unavailable={unavailableMovements} changes={previewChanges}
            originalIncident={!!(previewChanges&&insightTrigger)&&conditionKey(scenario)!==conditionKey(insightTrigger.group)}/>
          {onModifyPreview&&<ActionButton size="sm" variant="ghost" className="l3-preview-action" onClick={onModifyPreview}><Pencil size={12} aria-hidden/>Modify preview</ActionButton>}
          {onReuseLineup&&<ActionButton size="sm" variant="ghost" className="l3-preview-action" disabled={readOnly}
            onClick={()=>{setExpanded(false);onReuseLineup();}}><Plus size={13} aria-hidden/>Save as alternative trigger</ActionButton>}
          {!triggerInToolbar&&savedTriggerButton}
          {showEditAction&&triggerAuthoring?.directTarget&&<AlternativeTriggerMenu key={triggerAuthoring.directTarget.id} entry={triggerAuthoring.directTarget}
            onMenuOpenChange={triggerAuthoring.onManageMenuOpenChange}
            buttonRef={manageTriggerButton} disabled={readOnly} onManage={(group,action)=>{
              if(action==='edit'){
                returnToManage.current=true;
                startTrigger(()=>triggerAuthoring.onManageDirect(group,action));
              }else{
                setExpanded(false);
                triggerAuthoring.onManageDirect(group,action);
              }
            }}/>}
          {onExitAspPreview&&<ActionButton size="sm" variant="ghost" className="l3-preview-action" onClick={onExitAspPreview}><X size={12} aria-hidden/>Exit preview</ActionButton>}
          </div>
          {committedRoutes.length>0&&<ul className="l3-pattern" aria-label="Service Routes">{committedRoutes.map(({service:s,color,path,markerCode})=>{
            const label=(s.mission?s.mission+(s.kind==='shuttle'?' · T'+s.fromTrack:''):'T'+s.fromTrack+' Shuttle')+' · '+s.from+' ↔ '+s.to;
            return <li key={s.id}><span className="l3-route-label" style={{'--route-color':c[color]}}>
              {showTrainMarkers&&markerCode?<b className="l3-legend-marker" style={{color:c.paper}}>{markerCode}</b>:<i aria-hidden/>}
              {' '}{label}{!path&&<span> · Schematic</span>}</span></li>;
          })}</ul>}
          {loopsWithTurnbacks.length>0&&<details className="l3-route-details">
            <summary>Turnbacks</summary>
            <div>{loopsWithTurnbacks.map(({service:s})=><p key={s.id} className="l3-turnbacks">
              {loopsWithTurnbacks.length>1&&'DID '+s.mission+' · '}{s.from} {s.westPoints.includes('P09')?'pocket':'turnback'} {s.westPoints.join(' → ')} · {s.to} turnback {s.eastPoints.join(' → ')}{s.trainMovementNote?' · Train Movement':''}
            </p>)}</div>
          </details>}</>}
        </div>
        <div className="l3-viewport" data-tour="diagram" ref={viewportHost}>
        {zoomHint!==null&&zoomHint===Math.round(zoom*100)&&<div className="l3-zoom-hint" aria-hidden>{zoomHint}%</div>}
        <div className="l3-scroll" ref={scroll} aria-label="Scrollable Track Map" aria-description="Double-click or double-tap empty space to reset zoom, or press 0." tabIndex="0" onScroll={rememberViewport}
          aria-keyshortcuts={capturing||positioning?'0 Plus -':'Space 0 Plus -'}
          onPointerDown={e=>{
            if(!e.target.closest('.l3-point[role="button"], .l3-station-button, .l3-stranded-train, .l3-fleet-marker, .l3-distance-wrap button, .l3-distances[data-strip=true]')&&e.button===0&&e.pointerType!=='touch'){
              const el=e.currentTarget;
              el.focus({preventScroll:true});
              preserveScale();
              pan.current={start:e.clientX,y:e.clientY,left:el.scrollLeft,top:el.scrollTop,scale:el.getBoundingClientRect().width/el.offsetWidth};
              el.setPointerCapture(e.pointerId);
            }
          }}
          onPointerMove={e=>{if(pan.current){const p=pan.current;scroll.current.scrollLeft=p.left+(p.start-e.clientX)/p.scale;scroll.current.scrollTop=p.top+(p.y-e.clientY)/p.scale;}}}
          onPointerUp={()=>{pan.current=null;}} onPointerCancel={()=>{pan.current=null;}}>
          <div className="l3-drawing-stack" style={{width:display.metrics?Math.max(viewport,width):width,'--metrics-height':metricsHeight+'px'}}>
          <div className="l3-artboard" style={{width}}>
            <Base scene={scene} colors={c} studio onPointClick={readOnly?undefined:onPointClick||onPoint} onStationClick={readOnly?undefined:onStationClick}
              onInterstationContextMenu={trainReadOnly||!onAddStrandedTrain?undefined:openSegmentMenu} onStrandedTrainContextMenu={trainReadOnly||!onRemoveStrandedTrain?undefined:openMarkerMenu}
              onUpdateStrandedTrainId={trainReadOnly?undefined:onUpdateStrandedTrainId}
              strandedTrainInteraction={trainReadOnly||!onMoveStrandedTrain?undefined:trainDrag}/>
            {positioning?<FleetOverlay scene={scene} trains={profile.trains} selectedId={profile.selectedId}
              onSelect={selectTrain} onInspect={()=>setFleetTool('positions')} onMove={moveTrain} flaggedIds={allocation.review}/>:
              <Playback scene={scene} colors={c} playing={playing&&moving} speed={speed} slider={slider} clock={clock} resetKey={signature} showTrainMarkers={showTrainMarkers}/>}
          </div>
          {display.metrics&&<StationMetrics key={view} scene={scene} width={width} availableWidth={Math.max(viewport,width)} trip={trip} journey={journey}/>}
          </div>
        </div>
        </div>
        <div className="l3-stage-controls">
          {journey&&<JourneySummary trip={trip} journey={journey}/>}
          <div ref={toolbarRef} className="l3-toolbar" role="group" aria-label="Diagram Controls">
          {!positioning&&<div className="l3-playback" role="group" aria-label="Animation">
            <ActionButton size="icon" variant="outline" className="l3-play" disabled={!moving} onClick={togglePlayback} aria-label={playing&&moving?'Pause Animation':'Play Animation'} title={playing&&moving?'Pause Animation':'Play Animation'}>{playing&&moving?<Pause size={12} fill="currentColor"/>:<Play size={12} fill="currentColor"/>}</ActionButton>
            <ActionButton variant="plain" type="button" className="l3-speed" disabled={!moving} title="Change Playback Speed" aria-label={'Playback speed '+speed+' times. Change speed'} onClick={()=>setSpeed(speed===1?2:speed===2?.5:1)}>{speed}×</ActionButton>
            <input className="l3-scrub" aria-label="Animation Position" disabled={!moving} type="range" min="0" max="1000" defaultValue="0" ref={slider} onInput={e=>{clock.current=Number(e.currentTarget.value)/1000;e.currentTarget.dispatchEvent(new Event('l3-scrub'));}}/>
          </div>}
          {!hideControls&&historyActions}
          {capturing&&!directTargetName&&<div className="l3-trigger-actions" role="group" aria-label="Alternative Trigger">
            {triggerAuthoring.alternatives?.length>0&&<select aria-label="Trigger to Edit" value={triggerAuthoring.editingIndex??''}
              onChange={event=>triggerAuthoring.onSelect(event.target.value===''?null:Number(event.target.value))}>
              <option value="">New alternative</option>
              {triggerAuthoring.alternatives.map((group,index)=><option key={index} value={index}>Alternative {index+1} · {triggerSummary(group)}</option>)}
            </select>}
            <TriggerProtectionPicker scenario={scenario} onToggle={triggerAuthoring.onToggleArea}/>
            {triggerAuthoring.editingIndex!=null&&<IconButton label="Remove Trigger" onClick={()=>triggerAuthoring.onRemove(triggerAuthoring.editingIndex)}><Trash2 size={14} aria-hidden/></IconButton>}
            <IconButton label="Cancel Trigger" onClick={triggerAuthoring.onCancel}><X size={15} aria-hidden/></IconButton>
            <ActionButton size="sm" className="l3-trigger-apply" disabled={!triggerAuthoring.canApply} onClick={triggerAuthoring.onApply}>
              <Check size={14} aria-hidden/>{triggerAuthoring.editingIndex==null?'Add Trigger':'Update Trigger'}
            </ActionButton>
          </div>}
          {!hideControls&&editActions}
            {!hideControls&&!capturing&&theme==='light'&&!reduceMotion&&<div className="l3-toolbar-glass" aria-hidden="true">
              <LiquidGlass children={null} padding="0" cornerRadius={100} displacementScale={64}
                blurAmount={0.1} saturation={130} aberrationIntensity={2} elasticity={0} mouseContainer={toolbarRef}
                style={{position:'absolute',top:'50%',left:'50%',display:'grid',width:'100%',height:'100%'}}/>
            </div>}
            {!hideControls&&!capturing&&theme==='dark'&&<BorderBeam className="l3-toolbar-beam" aria-hidden="true"
              size="md" colorVariant="colorful" theme={theme} borderRadius={100}
              duration={3.8} saturation={1} strength={0.68} active={!reduceMotion}/>}
          </div>
          <p className="l3-dashboard-title">RIYADH METRO LINE 3 ALTERNATIVE SERVICE PLAN</p>
        </div>
      </div>
      {fleetActive&&<FleetPanel id={id+'-fleet'} period={period} profile={profile} allocation={allocation} trip={trip} onTripChange={setTrip}
        positions={positioning} onPositions={togglePositions} tool={fleetTool} onTool={setFleetTool}
        routeColors={new Map(committedRoutes.map(r=>[r.service.id,c[r.color]]))}
        onPeriod={value=>{setFleetTool(positioning?'positions':null);setPlanner(prev=>({...prev,period:value}));}} onUpdate={updateProfile}
        onSelect={id=>{selectTrain(id);revealTrain(id);}}
        onMove={(id,track,position)=>{moveTrain(id,track,position);revealTrain(id);}}
        onClose={()=>{showFleet(false);fleetButton.current?.focus({preventScroll:true});}}
        unavailable={unavailableMovements.length>0||result.services.some(s=>s.animation!=='verified')}
        stranded={scene.strandedTrains.length>0}/>}
    </div>
    {independentPreview&&<div className="alt-preview">
      <span>{independentPreview.mission?'DID '+independentPreview.mission:independentPreview.label}</span>
      <ActionButton size="sm" variant="ghost" onClick={onReturn}>Return to Service Pattern</ActionButton>
    </div>}
    {trainMenu&&<StrandedTrainMenu key={trainMenu.marker?.id||JSON.stringify(trainMenu.location)} menu={trainMenu} placement={trainMenu.marker?{allowed:true}:strandedTrainPlacement(scene,trainMenu.location)} onUpdateId={onUpdateStrandedTrainId} onClose={closeTrainMenu} onAdd={onAddStrandedTrain} onRemove={onRemoveStrandedTrain}/>}
  </section>;
}
