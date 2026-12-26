import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'motion/react';
import {EASE_OUT} from './components/beui/lib/ease';
import {Activity,ArrowLeft,FilePenLine,BookOpen,Layers3,MonitorPlay,Route,Save,ShieldCheck,SlidersHorizontal,Trash2} from 'lucide-react';
import {ActionButton,TipProvider} from './components/ProUI';
import {conditionKey,newAlternativeAfterSave,normalizeAlternativeTriggers,normalizeTriggerGroup,triggerSummary} from './domain/scenarioTriggers.js';
import {StudioHeader} from './components/StudioHeader';
import {ScenarioTourHint} from './components/ScenarioTour';
import {commandPreviews,railwayConditionActions} from './components/railwayCommands.js';
import {LoginPanel,AccountPanel} from './components/AccountAccess';
import LiveCursorOverlay from './components/LiveCursorOverlay';
import {useAuth,secureDashboard} from './useAuth';
import {NotificationProvider,useNotifications} from './components/NotificationIsland';
import {SceneLibrary} from './components/SceneLibrary';
import {ScenarioInspector} from './components/ScenarioInspector';
import {StudioPanels} from './components/StudioPanels';
import {STATIONS,POINTS,MISSIONS,emptyScenario,evaluate,toggleTrackBlock} from './domain/simulatorEngine.js';
import {SimulatorMap} from './map/SimulatorMap';
import {initialPlanner} from './map/fleetPlanning.js';
import {evaluateMovement,movementKey,normaliseMovements} from './domain/manualMovements';
import {MAX_STRANDED_TRAINS,normaliseStrandedTrains,normaliseTrainId} from './domain/strandedTrains';
import {buildScene,strandedTrainPlacement} from './map/geometry';
import {movementPreview} from './map/movementPreview';
import {aspChanges} from './domain/aspInsights.js';
import {chooseAspSuggestions, conditionSuggestions, incompleteConditionMatches, matchedAspTrigger, matchingMovementLineups, missionScenarioMatches, missionSuggestionMovements, startConditionQuery, unpublishedSuggestion, updateSimulationConditions} from './domain/unpublishedSuggestions.js';
import {managedMovementEntries,editScenarioMovement,snapshotDiagramMovements} from './domain/movementEditing';
import {useSharedScenarios} from './useSharedScenarios';
import {useScenarioHistory} from './useScenarioHistory';
import {scenarioHistoryShortcut} from './domain/scenarioHistory';
import {makeViewLink,readViewLink,sharedMovements} from './domain/viewLink.js';
import {openAspPreview, changeAspPreview, aspPreviewTitle} from './domain/aspPreview.js';
import {addPublishedScenarioTrigger,scenarioTan,updatePublishedScenario,deletePublishedScenario,approveSharedScenario,changeAllDrafts,draftSummary,getSharedScenario,createSharedScenario,duplicateSharedScenario,updateSharedScenario,deleteSharedScenario,addSharedScenarioTrigger,updateSharedScenarioTrigger,removeSharedScenarioTrigger,sharedRevisionNumber} from './domain/sharedScenarios';
import {resetAspTimer} from './map/AspTimer';
import {Controls} from './ScenarioControls';
import {ResultPanel} from './Results';
import {Catalog} from './pages/Catalog';
import {ScenarioManager} from './pages/ScenarioManager';
import {MatchingTriggerDialog} from './pages/MatchingTriggerDialog';
import {PublishedTanPanel} from './pages/PublishedTanPanel';
import {normalizeSavedScenarios,scenarioSnapshot,scenarioRecordRevision} from './domain/scenarioLibrary';
import {Dialog} from './Dialog';
import {titleCase} from './titleCase';
import './studio.css';
import './workspace.css';
import './beui-theme.css';
import './interaction-motion.css';
const pages=[['simulator','Service Simulator',Activity],['saved','Unpublished Scenarios',FilePenLine],['asp-library','ASP Library',BookOpen],['missions','Mission Register',Route],['areas','Protection Areas',ShieldCheck]];
function hasEditableAlternatives(entry){
 return !!entry&&normalizeAlternativeTriggers(entry.scenario.alternativeTriggers,entry.scenario).length>0;
}
function tourFollowsAction(kind,action){
 return (kind==='trigger'&&action==='add')||(kind==='manage'&&(action==='edit'||action==='remove'));
}
const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem('line3-studio:'+k))??fallback;}catch{return fallback;}};
const write=(k,v)=>{try{localStorage.setItem('line3-studio:'+k,JSON.stringify(v));return true;}catch{return false;}};
function validScenario(raw) {
 const defaults={...emptyScenario(),movements:[],strandedTrains:[],includeSuggested:false,emptyStart:false};
 if(!raw||typeof raw!=='object')return defaults;
 const list=(v,pass)=>[...new Set((Array.isArray(v)?v:[]).filter(pass))];
 const movements=normaliseMovements(raw.movements);
 const missionQuery=list(raw.missionQuery,id=>movements.some(spec=>spec.kind==='mission'&&spec.mission===id));
 const alternativeTriggers=normalizeAlternativeTriggers(raw.alternativeTriggers);
 // Older working copies stored some explicit platform selections in a separate field.
 const selectedBlocks = Array.isArray(raw.blockedTracks) ? raw.blockedTracks : [];
 const oldBlocks = raw.planTrackOverrides?.[4];
 const legacyBlocks = Array.isArray(oldBlocks) ? oldBlocks.filter(block =>
   ['3B2', '3C2', '3D3'].includes(block?.station)) : [];
 const platforms = new Map();
 for (const block of [...selectedBlocks, ...legacyBlocks]) {
   const track = Number(block?.track);
   if (STATIONS.includes(block?.station) && [1, 2].includes(track)) {
     platforms.set(block.station + ':' + track, {station: block.station, track});
   }
 }
 return {
   failedPoints:list(raw.failedPoints,v=>POINTS.some(p=>p.id===v)),
   ra:list(raw.ra,n=>Number.isInteger(n)&&n>0&&n<18),
   tp:list(raw.tp,n=>Number.isInteger(n)&&n>0&&n<18),
   blockedTracks:[...platforms.values()],plan:null,
   ...(alternativeTriggers.length?{alternativeTriggers}:{}),
   ...(missionQuery.length?{missionQuery}:{}),
   movements,strandedTrains:normaliseStrandedTrains(raw.strandedTrains),includeSuggested:movements.length>0&&raw.includeSuggested===true,emptyStart:raw.emptyStart===true || raw.plan!=null || raw.sourcePlan!=null,...(raw.movementsEdited===true?{movementsEdited:true}:{}),
 };
}
function scenarioSignature(s) {
 const fields=[s.failedPoints.slice().sort(),s.ra.slice().sort(),s.tp.slice().sort(),s.blockedTracks.map(x=>x.station+x.track).sort()];
 if(s.movements?.length)fields.push(s.movements.map(movementKey).sort());
 if(s.emptyStart)fields.push('empty-start');
 if(s.movementsEdited)fields.push('edited-movements');
 if(s.strandedTrains?.length)fields.push(normaliseStrandedTrains(s.strandedTrains));
 return JSON.stringify(fields);
}
function redirectLegacyLibrary(){
 const url=new URL(location.href);
 if(url.hash!=='#plans' && !(url.searchParams.has('plan') && ['', '#simulator'].includes(url.hash)))return;
 url.searchParams.delete('plan');
 url.hash='saved';
 history.replaceState(history.state,'',url);
}
const defaultPage=()=>pages.find(p=>p[0]===location.hash.slice(1))?.[0]||'simulator';
function initialWorkspace(){
 const link=readViewLink(location.hash);
 if(link)return {scenario:validScenario(null),...(link.error?{linkError:link.error}:{sharedView:link})};
 if(defaultPage()==='simulator'){
   const url=new URL(location.href);
   const params=url.searchParams;
   const retiredPreset=['normal','p03','p06','p02','p31','dual','epaf'].includes(params.get('scenario'));
   if(retiredPreset){
     params.delete('scenario');
     history.replaceState(history.state,'',url);
   }
   const point=params.get('point')?.toUpperCase();
   const selectedPoint=POINTS.some(p=>p.id===point);
   const keyList=family=>(params.get(family)||'').split(',').filter(n=>/^\d+$/.test(n)).map(Number);
   if(selectedPoint)return {scenario:validScenario({failedPoints:[point],ra:keyList('ra'),tp:keyList('tp')})};
   if(retiredPreset)return {scenario:validScenario(null)};
 }
 // A refresh or history traversal continues this tab. A newly opened URL
 // starts normal service even if the browser has a draft from another visit.
 const navigation=performance.getEntriesByType('navigation')[0]?.type;
 if(navigation==='reload'||navigation==='back_forward'){
   try{
     const tab=JSON.parse(sessionStorage.getItem('line3-studio:workspace'));
     if(tab?.scenario)return {...tab,scenario:validScenario(tab.scenario)};
   }catch{ /* Browser storage is optional. */ }
 }
 return {scenario:validScenario(null)};
}
function recoverableDraft(){
 // Older versions saved the diagram and editing context in separate keys.
 const draft=read('lastDraft',{scenario:read('current',null),editing:read('editing',null)});
 if(!draft?.scenario||!draft.editing?.baseline)return null;
 const scenario=validScenario(draft.scenario);
 const editing=draft.editing;
 if(!editing.draftTitle&&scenarioSnapshot(scenario)===scenarioSnapshot(validScenario(editing.baseline)))return null;
 return {scenario,editing};
}
function clearPresetLink(){
 const url=new URL(location.href);
 if(url.searchParams.has('scenario')||url.searchParams.has('point')||url.searchParams.has('plan')){
   url.searchParams.delete('scenario');
   url.searchParams.delete('point');
   url.searchParams.delete('plan');
   url.searchParams.delete('ra');
   url.searchParams.delete('tp');
   history.replaceState(history.state,'',url);
 }
}
function Shell(){
 const library=useSharedScenarios(validScenario);
 const auth=useAuth(library.offline);
 // Keep a manual fleet snapshot across library visits, outside the ASP and shared link.
 const [planner,setPlanner]=useState(initialPlanner);
 useEffect(()=>setPlanner(initialPlanner()),[auth.user?.id]);
 const [loginOpen,setLoginOpen]=useState(false),[accountOpen,setAccountOpen]=useState(false);
 const pendingLogin=useRef(null);
 const [page,setPage]=useState(defaultPage);
 const [startup]=useState(initialWorkspace);
 const [showTrainMarkers,setShowTrainMarkers]=useState(()=>startup.sharedView?.camera.showTrainMarkers??false);
 const [previousDraft,setPreviousDraft]=useState(recoverableDraft);
 const lastDraftWritten=useRef(null);
 const scenarioHistory=useScenarioHistory(startup.scenario,validScenario);
 const workspaceScenario=scenarioHistory.scenario;
 const [exploration,setExploration]=useState(null);
 const [sharedView,setSharedView]=useState(startup.sharedView??null);
 const [aspPreview,setAspPreview]=useState(()=>startup.sharedView?.preview??null);
 const temporaryScenario=useMemo(()=>aspPreview?JSON.parse(aspPreview.history.present):null,[aspPreview]);
 const [capture,setCapture]=useState(null);
 const [tour,setTour]=useState(null);
 const onManageMenuOpenChange=useCallback((open,entryId)=>{
   setTour(current=>{
     if(current?.kind!=='manage'||current.started||(!open&&current.menuId!==entryId))return current;
     const menuId=open?entryId:null;
     return current.menuId===menuId?current:{...current,menuId};
   });
 },[]);
 const directCaptureId=useRef(null);
 const [appearance,setAppearance]=useState(()=>{const value=read('appearance','dark');return ['dark','light','system'].includes(value)?value:'dark';});
 const [systemDark,setSystemDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches);
 const theme=appearance==='system'?(systemDark?'dark':'light'):appearance;
 useEffect(()=>{const media=matchMedia('(prefers-color-scheme: dark)');const change=()=>setSystemDark(media.matches);media.addEventListener('change',change);return()=>media.removeEventListener('change',change);},[]);
 const [preview,setPreview]=useState(null),[mobilePane,setMobilePane]=useState('canvas');
 const [glanceMission,setGlanceMission]=useState(null);
 const [areaPreview,setAreaPreview]=useState(null);
 const [highlightedCommand,setHighlightedCommand]=useState(null);
 const commandPreview=page==='simulator'?commandPreviews.get(highlightedCommand):null;
 const previewArea=useCallback(area=>setAreaPreview(previous=>previous?.type===area?.type&&previous?.id===area?.id?previous:area),[]);
 const previewMissionGlance=useCallback(id=>setGlanceMission(id),[]);
 const [timerSession,setTimerSession]=useState(0);
 const canvasRef=useRef(null);
 const previewPoint=useCallback(id=>{
   const canvas=canvasRef.current;
   if(!canvas)return;
   canvas.querySelector('[data-inspector-preview]')?.removeAttribute('data-inspector-preview');
   if(id)canvas.querySelector('[data-point="'+CSS.escape(id)+'"]')?.setAttribute('data-inspector-preview','');
 },[]);
 const [drawer,setDrawer]=useState(null),[modal,setModal]=useState(null);
 const records=library.items;
 const saved=useMemo(()=>records.filter(item=>!item.publishedAt),[records]);
 const published=useMemo(()=>records.filter(item=>item.publishedAt),[records]);
 const [review,setReview]=useState(null);
 const [tanRequest,setTanRequest]=useState(null),[publishedGrant,setPublishedGrant]=useState(null);
 const [localSaved]=useState(()=>normalizeSavedScenarios(read('saved',[]),validScenario));
 const [publishedLocal,setPublishedLocal]=useState(()=>read('publishedLocal',{}));
 const localPending=localSaved.filter(entry=>!publishedLocal[entry.id]?.done);
 const [saving,setSaving]=useState(false),[importing,setImporting]=useState(false);
 const operation=useRef(false),pendingCreates=useRef(new Map()),draftCreateId=useRef(null);
 const [name,setName]=useState(''),[description,setDescription]=useState(''),[saveIntent,setSaveIntent]=useState(null);
 const [catalog,setCatalog]=useState({key:0,q:'',detail:null});
 const [activeSavedId,setActiveSavedId]=useState(()=>sharedRevisionNumber(startup.editing?.revision)!==null?startup.editing.activeId??null:null);
 const [editMode,setEditMode]=useState(false);
 const activeSaved=records.find(item=>item.id===activeSavedId);
 const editingPublished=!!activeSaved?.publishedAt&&publishedGrant?.id===activeSaved.id&&publishedGrant.revision===activeSaved.revision&&auth.user?.id===publishedGrant.userId;
 const viewMode=Boolean(activeSavedId)&&(!editMode||(activeSaved?.publishedAt&&!editingPublished));
 const exploring=viewMode&&exploration!==null;
 const removingTrigger=capture?.action==='remove';
 const capturing=Boolean(capture&&!removingTrigger&&auth.user&&(capture.target||!viewMode));
 useEffect(()=>{
   const targetPage=removingTrigger&&capture.origin==='library'?'saved':'simulator';
   directCaptureId.current=page===targetPage&&auth.user?capture?.target?.id:null;
 },[page,auth.user?.id,capture?.target?.id,capture?.origin,removingTrigger]);
 const scenario=temporaryScenario??(capturing?capture.scenario:exploring?exploration.scenario:workspaceScenario);
 const viewingSavedAlternative=exploring&&exploration.savedAlternative===true;
 const useSavedMovements=!!aspPreview||capturing||(Boolean(activeSavedId)&&(!exploring||viewingSavedAlternative));
 const [activeRevision,setActiveRevision]=useState(()=>startup.editing?.revision??null);
 const [draftTitle,setDraftTitle]=useState(()=>{
   const value=startup.editing?.draftTitle;
   return typeof value==='string'&&value.trim()&&value.length<=90?value.trim():null;
 });
 const [draftBaseline,setDraftBaseline]=useState(()=>scenarioSnapshot(validScenario(startup.editing?.baseline??workspaceScenario)));
 const [deleteTarget,setDeleteTarget]=useState(null);
 const pendingSwitch=useRef(null);
 const {notify}=useNotifications();
 function requireLogin(action){
   if(library.offline){notify('Reconnect to sign in or save changes.');return false;}
   if(auth.userRef.current)return true;
   pendingLogin.current=action;setLoginOpen(true);return false;
 }
 async function signIn(username,password){
   await auth.login(username,password);setLoginOpen(false);
   const action=pendingLogin.current;pendingLogin.current=null;action?.();
   notify('Signed In');
 }
 async function signOut(){
   await auth.logout();setAccountOpen(false);setEditMode(false);setDrawer(null);notify('Signed Out');
 }
 useEffect(()=>{if(library.offline){pendingLogin.current=null;setLoginOpen(false);}},[library.offline]);
 useEffect(()=>{if(!auth.user){
   setTanRequest(null);setPublishedGrant(null);setReview(null);setTour(null);setCapture(null);setEditMode(false);setAccountOpen(false);setDrawer(null);setDeleteTarget(null);
   setModal(current=>['delete','save','match-trigger','published-tan','review-drafts'].includes(current)?null:current);
 }},[auth.user?.id]);
 useEffect(()=>{
   if(startup.linkError)notify(startup.linkError,'error');
 },[startup]);
 useEffect(()=>{
   function updatePage(){
     redirectLegacyLibrary();
     const link=readViewLink(location.hash);
     if(link&&!link.error){
       setSharedView(link);setAspPreview(link.preview);setShowTrainMarkers(link.camera.showTrainMarkers);
       setPreview(null);setCapture(null);setGlanceMission(null);setAreaPreview(null);setMobilePane('canvas');
     }else{
       setSharedView(null);setAspPreview(previous=>previous?.shared?null:previous);
       if(link?.error)notify(link.error,'error');
     }
     setPage(defaultPage());setDrawer(null);setModal(null);
   }
   window.addEventListener('hashchange',updatePage);
   return()=>window.removeEventListener('hashchange',updatePage);
 },[notify]);
 useEffect(()=>{
   if(page!=='simulator'){setAspPreview(null);setExploration(null);}
   setTour(current=>{
     if(!current||(page!=='simulator'&&page!=='saved'))return null;
     if(current.started)return page===(current.page??'simulator')?current:null;
     return current.menuId?{...current,menuId:null}:current;
   });
   setCapture(current=>{
     const targetPage=current?.action==='remove'&&current.origin==='library'?'saved':'simulator';
     return page===targetPage?current:null;
   });
 },[page]);
 useEffect(()=>{document.documentElement.dataset.theme=theme;document.documentElement.classList.toggle('dark',theme==='dark');document.documentElement.style.colorScheme=theme;write('appearance',appearance);document.querySelector('meta[name=theme-color]')?.setAttribute('content',theme==='dark'?'#000000':'#fff');},[theme,appearance]);
 const baseAssessment=useMemo(()=>evaluate(scenario),[scenario]);
 const hasIncident=Boolean(scenario.failedPoints.length||scenario.ra.length||scenario.tp.length||scenario.blockedTracks.length);
 const [preferredSuggestion,setPreferredSuggestion]=useState(null);
 const checkConditions=hasIncident&&(!useSavedMovements||Boolean(auth.user));
 const {matches:conditionMatches,areaTriggers}=useMemo(()=>checkConditions&&!library.error
   ?conditionSuggestions(scenario,records,baseAssessment):{matches:[]},
   [scenario,records,baseAssessment,checkConditions,library.error]);
 const relatedConditions=useMemo(()=>auth.user&&checkConditions&&!library.error?incompleteConditionMatches(scenario,records):[],
   [scenario,records,checkConditions,auth.user,library.error]);
 const newScenario=!activeSavedId&&!aspPreview&&scenario.emptyStart;
 const canQueryMissions=!useSavedMovements&&(!!auth.user||auth.loading||library.offline);
 const canCheckRoutes=!capturing&&(!!auth.user||newScenario||library.offline);
 const routeQuery=useMemo(()=>{
   if(!canCheckRoutes)return [];
   if(!activeSavedId&&!aspPreview)return scenario.movements.filter(spec=>spec.kind==='mission').map(spec=>spec.mission);
   return scenario.missionQuery??[];
 },[canCheckRoutes,activeSavedId,aspPreview,scenario.movements,scenario.missionQuery]);
 const usageRecords=useMemo(()=>activeSavedId?records.filter(record=>record.id!==activeSavedId):records,[records,activeSavedId]);
 const routeUsage=useMemo(()=>missionScenarioMatches(routeQuery,usageRecords),[routeQuery,usageRecords]);
 const usageStatus={missionIds:routeQuery,loading:library.loading,error:library.error,excludingCurrent:Boolean(activeSavedId)};
 const missionQuery=auth.user||library.offline?routeQuery:null;
 // A partial match identifies existing route use. Only a complete match can
 // supply the suggested lineup for all of the missions the user requested.
 const missionMatches=useMemo(()=>!missionQuery?.length||library.error?[]:routeUsage
   .filter(hit=>hit.matches.length===missionQuery.length).map(hit=>hit.record),[missionQuery,routeUsage,library.error]);
 const keepWorkingDiagram=useSavedMovements||scenario.movementsEdited||Boolean(draftTitle);
 // Applying a mission records a query. Changing the incident clears that query,
 // while its explicitly chosen trains stay in the workspace and route-use list.
 const missionLookupActive=!keepWorkingDiagram&&scenario.includeSuggested&&Boolean(scenario.missionQuery?.length);
 const lookup=useMemo(()=>chooseAspSuggestions(conditionMatches,missionMatches,missionLookupActive),
   [conditionMatches,missionMatches,missionLookupActive]);
 const matches=useSavedMovements?[]:lookup.matches;
 const firstLineupMatch=useMemo(()=>lookup.byMission&&matches.length>1
   ?matchingMovementLineups(scenario.movements,matches)[0]:null,[lookup.byMission,matches,scenario.movements]);
 const suggestion=useSavedMovements?null:matches.find(record=>record.id===preferredSuggestion)??lookup.preferred??firstLineupMatch??matches[0];
 const matchedByMission=lookup.byMission&&Boolean(suggestion);
 const areaTrigger=!matchedByMission&&suggestion?areaTriggers?.get(suggestion.id):undefined;
 const matchedMissionRoutes=matchedByMission?routeUsage.find(hit=>hit.record.id===suggestion.id)?.matches:undefined;
 const suggestedSpecs=useMemo(()=>matchedMissionRoutes?.some(match=>!match.exact)
   ?missionSuggestionMovements(suggestion.scenario.movements,missionQuery):suggestion?.scenario.movements,
   [matchedMissionRoutes,suggestion,missionQuery]);
 const result=useMemo(()=>{
   if(aspPreview)return {...baseAssessment,title:aspPreviewTitle(aspPreview),services:[],movementContext:aspPreview.history.present===aspPreview.original?(aspPreview.context??'Preview only'):'Preview only'};
   if(useSavedMovements)return {...baseAssessment,title:capturing?'Alternative Trigger':activeSaved?.name||'Unpublished Scenario',
     summary:'Saved train movements for this scenario.',services:[],
     movementContext:viewingSavedAlternative?'Alternative Trigger · '+triggerSummary(scenario):activeSaved?.publishedAt?'Published ASP':'Unpublished Scenario'};
   if(!hasIncident&&!suggestion)return baseAssessment;
   if(!suggestion){
     if(areaTriggers&&!library.loading&&!library.error){
       return {...baseAssessment,title:'No Available ASP',services:[],movementContext:'No movements from related ASPs fit this selection.'};
     }
     const title=library.error?'Scenario Library Unavailable':library.loading?'Loading Scenarios…':'No Matching ASP';
     return {...baseAssessment,title,summary:library.error||title,services:[],movementContext:''};
   }
   const {services,blocked}=unpublishedSuggestion(suggestion,scenario,baseAssessment,suggestedSpecs);
   const areaContext=blocked.length?services.length+' of '+(services.length+blocked.length)+' movements available':'Suggested by area';
   return {...baseAssessment,title:suggestion.name,status:services.length?'candidate':baseAssessment.status,
     summary:suggestion.publishedAt?'Suggested ASP from the ASP Library.':'Suggested ASP from Unpublished Scenarios.',
     movementContext:matchedByMission?'Suggested by Mission ID':areaTrigger?areaContext:'Suggested by trigger',services,blocked};
 },[aspPreview,useSavedMovements,viewingSavedAlternative,capturing,activeSaved?.name,activeSaved?.publishedAt,baseAssessment,hasIncident,suggestion,matchedByMission,areaTrigger,areaTriggers,suggestedSpecs,scenario,library.error,library.loading]);
 const clearScenarioPreview=()=>{clearPresetLink();setPreview(null);setGlanceMission(null);setAreaPreview(null);};
 const applyScenario=(v,mode='edit')=>{clearScenarioPreview();scenarioHistory[mode](v);};
 function resetExploration(){clearScenarioPreview();setPreferredSuggestion(null);setExploration(null);}
 function setConditions(update){
   if(operation.current)return false;
   setPreferredSuggestion(null);
   clearScenarioPreview();
   if(aspPreview){
     const next=validScenario(update(scenario));
     if(aspPreview.shared||conditionKey(next)){
       setAspPreview(current=>changeAspPreview(current,{type:'edit',value:next},validScenario));
       return true;
     }
     setAspPreview(null);
     update=s=>({...s,failedPoints:[],ra:[],tp:[],blockedTracks:[]});
   }
   if(capturing)setCapture(previous=>previous&&({...previous,error:'',scenario:validScenario(update(previous.scenario))}));
   else if(viewMode)setExploration(previous=>{
     const incident=previous?.selectingConditions?update(previous.scenario)
       :startConditionQuery(previous?.scenario??workspaceScenario,update);
     return {selectingConditions:true,scenario:validScenario({...incident,emptyStart:false,movements:[],movementsEdited:false,includeSuggested:false})};
   });
   else scenarioHistory.edit(current=>{
     const next=activeSavedId?update(current):updateSimulationConditions(current,update);
     // A diagram selection starts a condition lookup. Keep the chosen trains in the workspace.
     if(!next.missionQuery?.length||conditionKey(current)===conditionKey(next))return next;
     const {missionQuery,...incident}=next;
     return incident;
   });
   return true;
 }
 function set(update,queryMissions=false){
   if(operation.current||capturing)return false;
   if(aspPreview||(previewSource&&!newScenario&&!queryMissions)){editAspPreview(update);return true;}
   if(viewMode){
     clearScenarioPreview();
     setExploration(previous=>({
       selectingConditions:previous?.selectingConditions??false,
       scenario:validScenario(typeof update==='function'?update(previous?.scenario??workspaceScenario):update),
     }));
   }else applyScenario(update);
   return true;
 }
 const canUndo=!capturing&&!saving&&!importing&&(aspPreview?aspPreview.history.past.length>0:!viewMode&&scenarioHistory.canUndo);
 const canRedo=!capturing&&!saving&&!importing&&(aspPreview?aspPreview.history.future.length>0:!viewMode&&scenarioHistory.canRedo);
 function stepHistory(type){
   if(operation.current||!(type==='undo'?canUndo:canRedo))return;
   clearScenarioPreview();
   if(aspPreview)setAspPreview(current=>changeAspPreview(current,{type},validScenario));
   else scenarioHistory[type]();
 }
 const undoScenario=()=>stepHistory('undo');
 const redoScenario=()=>stepHistory('redo');
 useEffect(()=>{
   const onKeyDown=event=>{
     if(page!=='simulator')return;
     const dialogOpen=Boolean(modal||drawer||loginOpen||accountOpen||document.querySelector('dialog[open],[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"]'));
     const action=scenarioHistoryShortcut(event,{dialogOpen});
     if(action==='undo'&&canUndo){event.preventDefault();undoScenario();}
     if(action==='redo'&&canRedo){event.preventDefault();redoScenario();}
   };
   window.addEventListener('keydown',onKeyDown);
   return()=>window.removeEventListener('keydown',onKeyDown);
 },[page,modal,drawer,loginOpen,accountOpen,canUndo,canRedo,undoScenario,redoScenario]);
 const missionGlance=useMemo(()=>glanceMission?evaluateMovement({kind:'mission',mission:glanceMission},scenario,result):null,[glanceMission,scenario,result]);
 const scenarioKey=scenarioSignature(workspaceScenario);
 const configurationDirty=scenarioSnapshot(workspaceScenario)!==draftBaseline;
 const defaultTitle=activeSaved?.name||'New Scenario';
 const workingTitle=draftTitle??defaultTitle;
 const titleChanged=draftTitle!==null&&draftTitle!==defaultTitle;
 const dirty=configurationDirty||titleChanged;
 function stageTitle(value){
   if(!auth.userRef.current||viewMode||capturing||operation.current)return;
   const next=value.trim();
   if(!next||next.length>90)return;
   clearPresetLink();
   setDraftTitle(next===defaultTitle?null:next);
 }
 useEffect(()=>{
   if(sharedView)return;
   const workspace={scenario:workspaceScenario,editing:{activeId:activeSavedId,baseline:JSON.parse(draftBaseline),revision:activeRevision,draftTitle}};
   const serialized=JSON.stringify(workspace);
   try{sessionStorage.setItem('line3-studio:workspace',serialized);}catch{ /* Keep the simulator usable without storage. */ }
   if(dirty){
     if(write('lastDraft',workspace)){
       lastDraftWritten.current=serialized;
       setPreviousDraft(null);
     }
   }else if(lastDraftWritten.current){
     // Saving or discarding this draft must not clear a newer one in another tab.
     if(JSON.stringify(read('lastDraft',false))===lastDraftWritten.current)write('lastDraft',false);
     lastDraftWritten.current=null;
   }
 },[workspaceScenario,activeSavedId,draftBaseline,activeRevision,draftTitle,dirty,sharedView]);
 useEffect(()=>{
   if(dirty)return;
   const changes=new Set(['line3-studio:lastDraft','line3-studio:current','line3-studio:editing']);
   const sync=event=>{if(event.key===null||changes.has(event.key))setPreviousDraft(recoverableDraft());};
   window.addEventListener('storage',sync);
   return()=>window.removeEventListener('storage',sync);
 },[dirty]);
 useEffect(()=>{if(!dirty)return;const warn=event=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const movements=useMemo(()=>scenario.movements.map(spec=>evaluateMovement(spec,scenario,result)),[scenario,result]);
 function addMovements(specs) {
   if(capturing||operation.current)return [];
   const entries=normaliseMovements(specs).map(spec=>evaluateMovement(spec,scenario,result));
   const picked=entries.filter(entry=>entry.spec.kind==='mission').map(entry=>entry.spec.mission);
   const queryMissions=canQueryMissions&&picked.length>0;
   const present=previewSource&&!newScenario&&!queryMissions?previewSource.scenario.movements.map(movementKey):movements.map(item=>item.key);
   const added=entries.filter(entry=>!present.includes(entry.key));
   if(!added.length&&!queryMissions){notify('Movements already selected');return entries;}
   if(queryMissions)setPreferredSuggestion(null);
   const addingShuttle=added.some(entry=>entry.spec.kind==='shuttle');
   set(s=>({...s,movements:normaliseMovements([...s.movements,...added.map(entry=>entry.spec)]),
     ...((queryMissions||auth.user)&&picked.length?{missionQuery:[...(s.missionQuery??[]),...picked]}:{}),
     includeSuggested:!s.movementsEdited&&(queryMissions||s.includeSuggested||(!s.movements.length&&!s.emptyStart&&addingShuttle))}),queryMissions);
   if(added.length>1){const hidden=added.filter(entry=>!entry.service).length;notify(added.length+' movements added'+(hidden?' · '+hidden+' unavailable for preview':''));}
   return entries;
 }
 function editMovement(s,key,spec){
   const entries=aspPreview||(previewSource&&!newScenario)?s.movements.map(item=>({spec:item,key:movementKey(item)})):managedMovements;
   const next=editScenarioMovement(s,entries,key,spec);
   if(next===s)return s;
   return {...next,missionQuery:auth.user&&spec?.kind==='mission'?[...(s.missionQuery??[]),spec.mission]:s.missionQuery};
 }
 function removeMovement(key){set(s=>editMovement(s,key,null));}
 function updateMovement(key,spec){
   if(capturing||operation.current)return;
   if(!set(s=>editMovement(s,key,spec)))return;
   return Array.isArray(spec)?normaliseMovements(spec).map(item=>evaluateMovement(item,scenario,result)):evaluateMovement(spec,scenario,result);
 }
 function go(id,options={}){setMobilePane('canvas');setCatalog({key:Date.now(),q:options.q||'',detail:options.detail||null});setPage(id);setModal(null);setDrawer(null);if(location.hash!=='#'+id&&!(sharedView&&id==='simulator'&&page==='simulator'))location.hash=id;window.scrollTo({top:0});}
 function switchWorkspace(next,id=null,revision=scenarioRecordRevision(records.find(item=>item.id===id)),startingNew=false){
   setTour(current=>startingNew&&current?.kind==='create'?{...current,started:true}:null);
   draftCreateId.current=null;setPublishedGrant(null);
   if(sharedView){history.replaceState(history.state,'','#simulator');setSharedView(null);}
   setAspPreview(null);
   setDraftTitle(null);setCapture(null);setExploration(null);setPreferredSuggestion(null);resetAspTimer();setTimerSession(i=>i+1);applyScenario(next,'reset');setActiveSavedId(id);setEditMode(!id);
   setDraftBaseline(scenarioSnapshot(validScenario(next)));setActiveRevision(revision);go('simulator');
 }
 function requestSwitch(action){if(operation.current){notify('Please wait for the unpublished library update.');return;}if(dirty){pendingSwitch.current=action;setModal('unsaved');}else action();}
 function loadSaved(entry,editing=false){
   if(editing&&!requireLogin(()=>loadSaved(entry,true)))return;
   requestSwitch(async()=>{
     operation.current=true;setSaving(true);
     try{
       const current=await library.open(entry,editing);
       switchWorkspace(current.scenario,current.id,scenarioRecordRevision(current));if(editing&&!current.publishedAt)setEditMode(true);notify((editing&&!current.publishedAt?'Editing ':'Viewing ')+current.name);
     }catch(error){setModal(null);notify(error.message,'error');library.refresh();}
     finally{operation.current=false;setSaving(false);}
   });
 }
 function fresh(){requestSwitch(()=>{switchWorkspace({...emptyScenario(),emptyStart:true},null,null,true);notify('New Scenario · No Train Movements');});}
 function resumeDraft(){
   requestSwitch(()=>{
     // The last draft may have been saved or discarded in a different tab.
     const draft=recoverableDraft();
     if(!draft){setPreviousDraft(null);return;}
     const {scenario,editing}=draft;
     const id=sharedRevisionNumber(editing.revision)!==null?editing.activeId:null;
     if(id&&!requireLogin(resumeDraft))return;
     switchWorkspace(scenario,id,editing.revision??null);
     setEditMode(true);setDraftBaseline(scenarioSnapshot(validScenario(editing.baseline)));
     setDraftTitle(typeof editing.draftTitle==='string'?editing.draftTitle.trim().slice(0,90)||null:null);
     setPreviousDraft(null);
   });
 }
 function togglePoint(point){setConditions(s=>({...s,failedPoints:s.failedPoints.includes(point)?s.failedPoints.filter(p=>p!==point):[...s.failedPoints,point]}));}
 function toggleStation(station,track){setConditions(s=>toggleTrackBlock(s,station,track));}
 function addStrandedTrain(location){
   if(scenario.strandedTrains.length>=MAX_STRANDED_TRAINS){notify('This Scenario Has Reached Its Train Marker Limit.');return;}
   const marker=normaliseStrandedTrains([{...location,id:crypto.randomUUID()}])[0];
   if(!marker)return;
   const placement=strandedTrainPlacement(buildScene(scenario,displayed,'full'),marker);
   if(!placement.allowed){notify(placement.reason);return;}
   if(marker&&set(s=>({...s,strandedTrains:[...s.strandedTrains,marker]})))notify('Stranded Train Added');
 }
 function removeStrandedTrain(id){
   if(set(s=>({...s,strandedTrains:s.strandedTrains.filter(train=>train.id!==id)})))notify('Stranded Train Removed');
 }
 function moveStrandedTrain(id,location){
   const previous=scenario.strandedTrains.find(train=>train.id===id);
   if(!previous)return;
   const next=normaliseStrandedTrains([{...previous,...location,id}])[0];
   if(!next||(next.track===previous.track&&next.from===previous.from&&next.to===previous.to&&Math.abs(next.position-previous.position)<1e-9))return;
   const placement=strandedTrainPlacement(buildScene(scenario,displayed,'full'),next);
   if(!placement.allowed){notify(placement.reason);return;}
   set(s=>({...s,strandedTrains:s.strandedTrains.map(train=>train.id===id?next:train)}));
 }
 function updateStrandedTrainId(id,value){
   const trainId=normaliseTrainId(value);
   if(trainId===null)return;
   if(set(s=>({...s,strandedTrains:normaliseStrandedTrains(s.strandedTrains.map(train=>train.id===id?{...train,trainId}:train))})))notify('Train ID Saved');
 }
 function addArea(kind,id){const k=kind.toLowerCase();if(!setConditions(s=>({...s,[k]:[...new Set([...s[k],id])]})))return;go('simulator');notify(kind+id+' added to scenario');}
 function diagramSaveIntent(copy=false,saveName=workingTitle){
   if(aspPreview)return null;
   const id=copy?null:activeSavedId;
   const movements=diagramMovements;
   const configuration={
     ...validScenario({...workspaceScenario,movements,missionQuery:undefined,movementsEdited:true,includeSuggested:false}),
     alternativeTriggers:normalizeAlternativeTriggers(workspaceScenario.alternativeTriggers,workspaceScenario),
   };
   // A pure rename may preserve legacy stored fields. A newly drawn mission
   // still needs to be written, even if the only other change was the title.
   const titleOnly=Boolean(id&&saveName!==defaultTitle&&!configurationDirty&&movements.length===workspaceScenario.movements.length);
   if(!id&&!copy&&!draftCreateId.current)draftCreateId.current=crypto.randomUUID();
   return {kind:'current',id,revision:id?activeRevision:null,createId:copy?crypto.randomUUID():id?null:draftCreateId.current,configuration,titleOnly};
 }
 async function saveInlineTitle(value,sourceSuggestion){
   const next=value.trim();
   if(!next||next.length>90||!auth.userRef.current||operation.current||capturing||alt||aspPreview)return false;
   if(sourceSuggestion){
     if(next===sourceSuggestion.name)return true;
     const intent={kind:'metadata',id:sourceSuggestion.id,revision:scenarioRecordRevision(sourceSuggestion)};
     const updated=await save(null,{intent,name:next,description:sourceSuggestion.description});
     if(updated)setPreferredSuggestion(sourceSuggestion.id);
     return updated;
   }
   if(exploring&&!viewingSavedAlternative)return false;
   if(activeSavedId&&!activeSaved){notify('The saved ASP is unavailable. Refresh the library to reopen it.','error');return false;}
   if(viewMode&&next===activeSaved.name)return true;
   // Viewing a saved record (including its alternative) only changes its name.
   // An editor submitting a working diagram also saves the current movements.
   const intent=viewMode?{kind:'metadata',id:activeSaved.id,revision:activeRevision}:diagramSaveIntent(false,next);
   if(!intent.id&&lineupMatches.length){
     stageTitle(next);saveDialog(false,null,next);return true;
   }
   return save(null,{intent,name:next,description:activeSaved?.description||''});
 }
 function saveDialog(copy=false,after=null,saveName=workingTitle){
   if(aspPreview)return;
   if(!requireLogin(()=>saveDialog(copy,after,saveName)))return;
   if(capturing||exploring)return;
   setName(copy?saveName.slice(0,85).trimEnd()+' Copy':saveName);
   setDescription(activeSaved?.description||'');setSaveIntent({...diagramSaveIntent(copy,saveName),after});
   setModal(!copy&&lineupMatches.length?'match-trigger':'save');
 }
 function renameScenario(entry){if(!requireLogin(()=>renameScenario(entry)))return;setName(entry.name);setDescription(entry.description||'');setSaveIntent({kind:'metadata',id:entry.id,revision:scenarioRecordRevision(entry)});setModal('save');}
 function beginEdit(tab=null){if(activeSaved?.publishedAt){requestPublished('edit',activeSaved);return;}if(operation.current||aspPreview||capturing)return;if(!requireLogin(()=>beginEdit(tab)))return;resetExploration();setCapture(null);setEditMode(true);setModal(null);setDrawer(tab);}
 function saveFromDiagram(){
   if(aspPreview||viewMode||!requireLogin(saveFromDiagram))return;
   if(capturing||operation.current)return;
   if(activeSavedId&&!activeSaved){library.refresh();notify('The saved ASP is unavailable. Refresh the library to reopen it.','error');return;}
   if(activeSaved){
     save(null,{intent:diagramSaveIntent(),name:workingTitle,description:activeSaved.description||''});
   }else saveDialog();
 }
 async function save(e,direct){
   e?.preventDefault();
   const intent=direct?.intent??saveIntent;
   const saveName=direct?.name??name;
   if(operation.current||!intent||!saveName.trim()||capturing||aspPreview||(exploring&&intent.kind!=='metadata'))return false;
   if(!requireLogin(()=>save(null,direct)))return;
   operation.current=true;setSaving(true);let after;
   try{
     const savedConfiguration=intent.kind==='metadata'||intent.titleOnly
       ?(await getSharedScenario(intent.id)).scenario:intent.configuration;
     const data={name:saveName,description:direct?.description??description,scenario:savedConfiguration};
     const changes={...data,revision:sharedRevisionNumber(intent.revision)};
     const returned=intent?.id
       ?(editingPublished&&intent.id===activeSavedId?await updatePublishedScenario(intent.id,changes,publishedGrant.tan):await updateSharedScenario(intent.id,changes))
       :await createSharedScenario({...data,id:intent?.createId??crypto.randomUUID()});
     const entry=library.accept(returned);
     if(intent?.kind!=='metadata'){
       draftCreateId.current=null;
       const alternative=newAlternativeAfterSave(JSON.parse(draftBaseline),entry.scenario);
       setExploration(alternative?{savedAlternative:true,selectingConditions:false,scenario:{...entry.scenario,...alternative}}:null);
       setDraftTitle(null);setCapture(null);applyScenario(entry.scenario,'replace');setActiveSavedId(entry.id);setDraftBaseline(scenarioSnapshot(entry.scenario));
       setActiveRevision(scenarioRecordRevision(entry));setEditMode(false);setDrawer(null);
     }else if(entry.id===activeSavedId&&activeRevision===intent.revision)setActiveRevision(scenarioRecordRevision(entry));
     if(editingPublished)setPublishedGrant(null);
     if(!intent.id)setTour(current=>current?.kind==='create'&&current.started?null:current);
     setModal(null);notify(intent?.id?'Scenario updated':'Saved to Unpublished Scenarios');
     after=intent?.after;pendingSwitch.current=null;
   }catch(error){notify(error.message||'Could not save this scenario. Your draft is still on this device.','error');library.refresh();return false;}
   finally{operation.current=false;setSaving(false);}
   after?.();
   return true;
 }
 async function duplicateScenario(entry){
   if(operation.current)return;
   if(!requireLogin(()=>duplicateScenario(entry)))return;
   const key='duplicate:'+entry.id+':'+entry.revision;
   operation.current=true;setSaving(true);
   try{
     const id=pendingCreates.current.get(key)||crypto.randomUUID();
     pendingCreates.current.set(key,id);
     library.accept(await duplicateSharedScenario(entry.id,id));pendingCreates.current.delete(key);
     notify('Scenario copy saved to Unpublished Scenarios');
   }catch(error){if(error.status===409)pendingCreates.current.delete(key);notify(error.message,'error');}
   finally{operation.current=false;setSaving(false);}
 }
 function showMatchingTrigger(record,trigger){
   // Markers, extra draft alternatives and a working title are outside the trigger being saved.
   if(dirty&&(draftTitle||workspaceScenario.strandedTrains.length||workspaceScenario.alternativeTriggers?.length)){
     lastDraftWritten.current=null;setPreviousDraft(recoverableDraft());
   }
   switchWorkspace(record.scenario,record.id,scenarioRecordRevision(record));
   if(matchedAspTrigger(record,trigger)?.kind==='alternative'){
     setExploration({savedAlternative:true,selectingConditions:false,scenario:{...record.scenario,...trigger}});
   }
   pendingSwitch.current=null;
 }
 async function submitMatchingTrigger(entry){
   if(operation.current||!auth.userRef.current||!reviewTrigger||!reviewMatches.includes(entry))return;
   const existing=matchedAspTrigger(entry,reviewTrigger);
   if(entry.publishedAt&&!existing){
     requestPublished('edit',entry,{trigger:reviewTrigger,after:saveIntent.after});return;
   }
   operation.current=true;setSaving(true);
   try{
     const updated=existing?await getSharedScenario(entry.id)
       :await addSharedScenarioTrigger(entry.id,reviewTrigger,entry.revision);
     const record=library.accept(updated);
     if(existing&&(!matchingMovementLineups(saveIntent.configuration.movements,[record]).length||!matchedAspTrigger(record,reviewTrigger))){
       notify('This ASP changed. Review the matching movements and conditions again.','error');return;
     }
     showMatchingTrigger(record,reviewTrigger);
     notify(existing?'Viewing '+record.name:'Trigger saved to '+record.name);
   }catch(error){notify(error.message,'error');library.refresh();return;}
   finally{operation.current=false;setSaving(false);}
   saveIntent.after?.();
 }
 function requestPublished(action,entry,triggerSave=null){
   if(!entry?.publishedAt||operation.current||!auth.userRef.current)return;
   const open=async()=>{
     operation.current=true;setSaving(true);
     try{
       const challenge=await scenarioTan(entry.id,{step:'request',action,revision:entry.revision});
       setTanRequest({action,entry,challenge,triggerSave,receivedAt:performance.now()});setModal('published-tan');
     }catch(error){notify(error.message,'error');library.refresh();}
     finally{operation.current=false;setSaving(false);}
   };
   if(action==='edit'&&!triggerSave)requestSwitch(open);else open();
 }
 async function finishPublished({action,entry,challenge,triggerSave}){
   if(!auth.userRef.current)throw new Error('Sign in again to continue.');
   if(triggerSave){
     const updated=await addPublishedScenarioTrigger(entry.id,triggerSave.trigger,entry.revision,challenge.tan);
     showMatchingTrigger(library.accept(updated),triggerSave.trigger);
     notify('Trigger saved to '+updated.name);
   }else if(action==='edit'){
     const current=await getSharedScenario(entry.id);
     await scenarioTan(entry.id,{step:'edit',tan:challenge.tan});
     const record=library.accept(current);
     switchWorkspace(record.scenario,record.id,scenarioRecordRevision(record));
     setPublishedGrant({id:record.id,revision:record.revision,userId:auth.userRef.current.id,tan:challenge.tan});
     setEditMode(true);notify('Editing '+record.name);
   }else{
     await deletePublishedScenario(entry.id,entry.revision,challenge.tan);
     library.remove(entry.id);
     if(activeSavedId===entry.id){setActiveSavedId(null);setActiveRevision(null);setEditMode(true);setPublishedGrant(null);setDraftTitle(null);}
     notify(entry.name+' deleted from ASP Library');
   }
   setTanRequest(null);setModal(null);
   triggerSave?.after?.();
 }
 async function reviewDrafts(action,entry=null){
   if(operation.current||!auth.userRef.current)return;
   if(entry){
     setReview({action,entry});
   }else{
     operation.current=true;setSaving(true);
     try{
       const summary=await draftSummary();
       if(!summary.count){await library.refresh();notify('There are no unpublished scenarios.');return;}
       setReview({action,summary});
     }catch(error){notify(error.message,'error');return;}
     finally{operation.current=false;setSaving(false);}
   }
   setModal('review-drafts');
 }
 async function confirmDrafts(){
   if(!review||operation.current||!auth.userRef.current)return;
   operation.current=true;setSaving(true);
   const {action,entry,summary}=review;
   try{
     if(entry){
       library.accept(await approveSharedScenario(entry.id,entry.revision));
     }else{
       await changeAllDrafts(action,summary);
       if(action==='delete'&&activeSaved&&!activeSaved.publishedAt){
         setActiveSavedId(null);setActiveRevision(null);setEditMode(true);setDraftTitle(null);
         setDraftBaseline(scenarioSnapshot(validScenario({...emptyScenario(),emptyStart:true})));
       }
       await library.refresh();
     }
     setModal(null);setReview(null);
     const subject=entry?entry.name:summary.count+(summary.count===1?' scenario':' scenarios');
     notify(subject+(action==='delete'?' deleted':' published to ASP Library'));
   }catch(error){
     notify(error.message,'error');
     if(error.status===409){setModal(null);setReview(null);await library.refresh();}
   }finally{operation.current=false;setSaving(false);}
 }
 function requestDelete(entry){if(operation.current)return;if(!requireLogin(()=>requestDelete(entry)))return;setDeleteTarget(entry);setModal('delete');}
 async function deleteScenario(){
   if(!deleteTarget||operation.current)return;
   if(!requireLogin(deleteScenario))return;
   operation.current=true;setSaving(true);
   try{
     await deleteSharedScenario(deleteTarget.id,deleteTarget.revision);
     library.remove(deleteTarget.id);
     if(activeSavedId===deleteTarget.id){setDraftTitle(null);setActiveSavedId(null);setActiveRevision(null);setEditMode(true);setDraftBaseline(scenarioSnapshot(validScenario({...emptyScenario(),emptyStart:true})));}
     setModal(null);setDeleteTarget(null);notify('Scenario removed from the unpublished library');
   }catch(error){notify(error.message,'error');library.refresh();}
   finally{operation.current=false;setSaving(false);}
 }
 async function importLocalScenarios(){
   if(operation.current||!localPending.length)return;
   if(!requireLogin(importLocalScenarios))return;
   operation.current=true;setImporting(true);let done=0;
   const mapping={...publishedLocal};
   try{
     for(const entry of localPending){
       const id=mapping[entry.id]?.sharedId||crypto.randomUUID();
       mapping[entry.id]={sharedId:id,done:false};
       if(!write('publishedLocal',mapping))throw new Error('Could not prepare local scenario saving. Your local copies are unchanged.');
       setPublishedLocal({...mapping});
       const shared=await createSharedScenario({...entry,id,imported:true});
       library.accept(shared);mapping[entry.id]={sharedId:shared.id,done:true};
       write('publishedLocal',mapping);setPublishedLocal({...mapping});done++;
     }
     notify(done+' local scenarios saved to Unpublished Scenarios');
   }catch(error){notify((done?done+' saved. ':'')+error.message,'error');}
   finally{operation.current=false;setImporting(false);library.refresh();}
 }
 const assessmentAction={id:'assessment',label:'Service Assessment',icon:BookOpen,group:'Workspace',onSelect:()=>setModal('assessment')};
 function applyRailwayCommand({type,id,station,track}){
   go('simulator');
   if(type==='point')togglePoint(id);
   else if(type==='platform')toggleStation(station,track);
   else setConditions(current=>({...current,[type]:current[type].includes(id)?current[type].filter(key=>key!==id):[...current[type],id]}));
 }
 const actions=[...(page==='simulator'?[assessmentAction]:[]),...pages.map(([id,label,icon])=>({id,label,icon,group:'Workspace',onSelect:()=>go(id)})),...railwayConditionActions(scenario,applyRailwayCommand),...records.map(entry=>({id:'saved-'+entry.id,label:entry.name,icon:entry.publishedAt?BookOpen:FilePenLine,group:entry.publishedAt?'ASP Library':'Unpublished Scenarios',onSelect:()=>loadSaved(entry)})),...MISSIONS.map(m=>({id:'mission-'+m.id,label:'DID '+m.id,
   description:page==='simulator'&&canQueryMissions?'Apply Mission ID · '+m.description:m.description,group:'Missions',icon:Route,onSelect:()=>{
     if(page==='simulator'&&canQueryMissions){setMobilePane('canvas');addMovements([{kind:'mission',mission:m.id}]);}
     else go('missions',{detail:m});
   }}))];
 const alt=preview?result.options.find(option=>option.status==='candidate'&&option.service?.id===preview):null;
 const explicitOnly=useSavedMovements||scenario.movementsEdited||(scenario.emptyStart&&!hasIncident&&!matchedByMission);
 const usesIncidentTitle=hasIncident&&!scenario.movementsEdited&&(!movements.length||(conditionMatches.length>0&&scenario.includeSuggested));
 const previewSource=!aspPreview&&!capturing&&!alt&&(hasIncident||matchedByMission)
   ? (viewMode&&(!exploring||viewingSavedAlternative)?activeSaved:(usesIncidentTitle||matchedByMission)&&!useSavedMovements&&!draftTitle?suggestion:null)
   :null;
 function editAspPreview(update){
   if(operation.current||(!aspPreview&&!previewSource))return;
   clearScenarioPreview();
   setAspPreview(previous=>{
     const current=previous??openAspPreview(previewSource,scenario,
       matchedByMission?snapshotDiagramMovements([...suggestedSpecs,...scenario.movements],workingDisplay.services):undefined);
     return update?changeAspPreview(current,{type:'edit',value:update},validScenario):current;
   });
 }
 function leaveAspPreview(){
   clearScenarioPreview();setAspPreview(null);
   if(sharedView){setSharedView(null);history.replaceState(history.state,'','#simulator');}
 }
 const workingDisplay=useMemo(()=>{
   const includeSuggested=!useSavedMovements&&scenario.includeSuggested&&(!scenario.missionQuery?.length||hasIncident||matchedByMission);
   const display=movementPreview(result,movements,includeSuggested,explicitOnly);
   if(useSavedMovements||usesIncidentTitle||matchedByMission){
     return {...display,title:result.title,movementContext:result.movementContext,manualPreview:true};
   }
   return display;
 },[result,movements,scenario.includeSuggested,scenario.missionQuery,hasIncident,explicitOnly,usesIncidentTitle,useSavedMovements,matchedByMission]);
 const managedMovements=useMemo(()=>managedMovementEntries(movements,workingDisplay.services),[movements,workingDisplay.services]);
 const displayed=useMemo(()=>alt?{...result,status:'candidate',services:[alt.service],manualPreview:true,
   title:'Independent Mission Preview · '+(alt.mission?'DID '+alt.mission:alt.label),movementContext:'',summary:alt.reason}:workingDisplay,[alt,result,workingDisplay]);
 // Use the same movement snapshot for duplicate detection and persistence.
 const diagramMovements=useMemo(()=>snapshotDiagramMovements(workspaceScenario.movements,displayed.services),
   [workspaceScenario.movements,displayed.services]);
 const canReuseLineup=!!auth.user&&!activeSavedId&&!aspPreview&&!alt&&!capturing&&!sharedView&&hasIncident&&!library.error;
 const lineupMatches=useMemo(()=>canReuseLineup?matchingMovementLineups(diagramMovements,records):[],
   [canReuseLineup,diagramMovements,records]);
 const reviewConfiguration=modal==='match-trigger'?saveIntent?.configuration:null;
 const reviewTrigger=useMemo(()=>{
   if(!reviewConfiguration)return null;
   const {failedPoints,ra,tp,blockedTracks}=reviewConfiguration;
   return normalizeTriggerGroup({failedPoints,ra,tp,blockedTracks});
 },[reviewConfiguration]);
 const reviewMatches=useMemo(()=>reviewTrigger&&!library.error?matchingMovementLineups(reviewConfiguration.movements,records):[],
   [reviewTrigger,reviewConfiguration,records,library.error]);
 const showingSuggestion=!alt&&!useSavedMovements&&((!scenario.movementsEdited&&!movements.length)||scenario.includeSuggested||matchedByMission);
 const showSuggestionChoices=showingSuggestion&&!draftTitle&&matches.length>1;
 const showsConditionResult=showingSuggestion&&!draftTitle&&usesIncidentTitle&&!matchedByMission;
 const showConditionLookup=auth.user&&hasIncident&&!alt&&(!viewMode||exploring||aspPreview||capturing)
   &&(!showsConditionResult||relatedConditions.length>0);
 const lookupMatches=showsConditionResult?[]:conditionMatches;
 function previewLibraryMatch(entry){
   if(operation.current||aspPreview||capturing)return;
   clearScenarioPreview();
   setAspPreview(openAspPreview(entry,scenario));
 }
 const insightSource=previewSource??(showingSuggestion?suggestion:null);
 const insightTrigger=useMemo(()=>alt||capturing?null:aspPreview?.matchedTrigger??matchedAspTrigger(insightSource,scenario),[alt,capturing,aspPreview?.matchedTrigger,insightSource,scenario]);
 const unavailableMovements=insightSource&&!useSavedMovements?result.blocked:movements.filter(entry=>!entry.service);
 const previewChanges=useMemo(()=>aspPreview&&!alt&&!capturing?aspChanges(JSON.parse(aspPreview.original),temporaryScenario):null,[aspPreview,temporaryScenario,alt,capturing]);
 const candidateTarget=capturing?capture.target:auth.user&&!aspPreview&&!alt
   ?previewSource??(!exploring?activeSaved:null):null;
 const directTarget=candidateTarget?.publishedAt?null:candidateTarget;
 const triggerBase=capture?.target?.scenario??workspaceScenario;
 const alternatives=triggerBase.alternativeTriggers??[];
 const selectedKey=capturing?conditionKey(capture.scenario):null;
 const originalKey=conditionKey(capture?.original);
 const primaryDuplicate=selectedKey!==null&&selectedKey===conditionKey(triggerBase);
 const otherDuplicate=selectedKey!==null&&alternatives.some((group,index)=>index!==capture.index&&selectedKey!==originalKey&&conditionKey(group)===selectedKey);
 const validTrigger=Boolean(selectedKey&&selectedKey!==originalKey&&!primaryDuplicate&&!otherDuplicate&&!capture?.unavailable);
 const canApply=validTrigger&&!saving;
 function startTour(kind){
   if(!auth.userRef.current||operation.current)return;
   if(capture||aspPreview){
     if(tourFollowsAction(kind,capture?.action)){
       setMobilePane('canvas');setTour({kind,started:true,page});
     }else notify('Finish or close the current preview or trigger editor to start this tour.');
     return;
   }
   if(kind==='manage'&&page==='simulator'&&!hasEditableAlternatives(directTarget))go('saved');
   else if(kind==='trigger'&&(page!=='simulator'||!directTarget))go('saved');
   else if(page!=='simulator'&&page!=='saved')go('saved');
   else if(page==='simulator')setMobilePane(kind==='create'?'library':'canvas');
   setTour({kind,started:false});
 }
 function currentTourStep(){
   if(!tour.started)return tour.menuId?'choose':'start';
   if(tour.kind==='manage'){
     if(capture?.unavailable)return 'unavailable';
     if(removingTrigger)return 'confirm';
   }
   if(tour.kind!=='create')return validTrigger?'save':'conditions';
   if(modal==='save')return 'name';
   return hasIncident||scenario.movements.length||scenario.strandedTrains.length?'save':'conditions';
 }
 function tourLibraryState(){
   if(page!=='saved'||tour.started||tour.kind==='create')return null;
   if(library.loading)return 'loading';
   if(library.error)return 'error';
   if(!saved.length)return 'empty';
   if(tour.kind==='manage'&&!saved.some(hasEditableAlternatives))return 'no-alternatives';
   return null;
 }
 const manageTour=tour?.kind==='manage';
 const showTour=auth.user&&tour&&!loginOpen&&!accountOpen&&(!removingTrigger||manageTour)&&(!modal||modal==='save'&&tour.kind==='create'&&tour.started);
 const tourTarget=capture?.target??(tour?.menuId?saved.find(entry=>entry.id===tour.menuId):directTarget);
 const tourHint=showTour?{kind:tour.kind,step:currentTourStep(),targetName:tourTarget?.name,
   targetId:capture?.target?.id??tour?.menuId,action:capture?.action,
   originalSummary:capture?.original?triggerSummary(capture.original):null,libraryState:tourLibraryState()}:null;
 function startDirectTrigger(entry,origin,group=null,action='add'){
   if(!entry?.id||entry.publishedAt||!auth.userRef.current||operation.current||capture)return;
   const key=conditionKey(group);
   const original=action==='add'?null:entry.scenario.alternativeTriggers?.find(item=>conditionKey(item)===key);
   if(action!=='add'&&(!original||key===conditionKey(entry.scenario)))return;
   const scenario=validScenario({...emptyScenario(),...original,emptyStart:true,movementsEdited:true,movements:entry.scenario.movements});
   setCapture({index:null,target:entry,origin,action,original,scenario});
   setTour(current=>tourFollowsAction(current?.kind,action)
     ?{kind:current.kind,started:true,page:action==='remove'&&origin==='library'?'saved':'simulator'}:null);
   if(action!=='remove'){clearScenarioPreview();setAspPreview(null);go('simulator');}
 }
 function cancelTrigger(){
   if(operation.current)return;
   clearScenarioPreview();setCapture(null);setTour(null);
   if(capture?.origin==='library')go('saved');
 }
 function closeTriggerRemoval(){
   setCapture(null);setTour(null);
 }
 async function saveDirectTrigger(){
   if(operation.current||!auth.userRef.current||!capture?.target||capture.unavailable||(!removingTrigger&&!canApply))return;
   const {target,original,action}=capture;
   const {failedPoints,ra,tp,blockedTracks}=capture.scenario;
   const trigger=normalizeTriggerGroup({failedPoints,ra,tp,blockedTracks});
   operation.current=true;setSaving(true);
   try{
     let updated;
     if(action==='remove')updated=await removeSharedScenarioTrigger(target.id,original,target.revision);
     else if(action==='edit')updated=await updateSharedScenarioTrigger(target.id,original,trigger,target.revision);
     else updated=await addSharedScenarioTrigger(target.id,trigger,target.revision);
     const entry=library.accept(updated);
     if(directCaptureId.current===target.id&&auth.userRef.current){
       if(action==='remove'){
         closeTriggerRemoval();
         // Live suggestions follow the selected incident. A saved view of a removed alternative returns to its primary.
         if(activeSavedId===entry.id&&!dirty){
           applyScenario(entry.scenario,'reset');
           setDraftBaseline(scenarioSnapshot(entry.scenario));setActiveRevision(scenarioRecordRevision(entry));
           if(viewingSavedAlternative){
             const remaining=entry.scenario.alternativeTriggers?.find(item=>conditionKey(item)===conditionKey(scenario));
             setExploration(remaining?{...exploration,scenario:{...entry.scenario,...remaining}}:null);
           }
         }
       }else{
         // A library shortcut can be opened over an unrelated unsaved workspace.
         if(dirty){lastDraftWritten.current=null;setPreviousDraft(recoverableDraft());}
         switchWorkspace(entry.scenario,entry.id,scenarioRecordRevision(entry));
         setExploration({savedAlternative:true,selectingConditions:false,scenario:{...entry.scenario,...trigger}});
       }
     }
     notify((action==='remove'?'Trigger removed from ':'Trigger saved to ')+entry.name);
   }catch(error){
     let latest=target,message=error.message,missing=error.status===404,unavailable='';
     if(error.status===409||error.code==='primary_trigger'){
       try{
         latest=library.accept(await getSharedScenario(target.id));
         if(original&&(!latest.scenario.alternativeTriggers?.some(item=>conditionKey(item)===originalKey)||conditionKey(latest.scenario)===originalKey))
           unavailable='This alternative was changed or removed. Choose an alternative again.';
         message=error.code==='trigger_exists'?'These conditions already trigger this ASP.':
           'This ASP changed. Review your selection and click '+(action==='remove'?'Remove trigger':'Save trigger')+' again.';
       }catch(refreshError){missing=refreshError.status===404;message=refreshError.message;}
     }
     if(missing){library.remove(target.id);unavailable='This ASP was removed from the library.';}
     setCapture(current=>current?.target?.id===target.id?{...current,target:latest,unavailable,error:message,
       scenario:{...current.scenario,movements:latest.scenario.movements}}:current);
   }finally{operation.current=false;setSaving(false);}
 }
 function startTrigger(){
   if(operation.current||aspPreview||viewMode||!auth.userRef.current)return;
   clearScenarioPreview();setDrawer(null);setModal(null);setMobilePane('canvas');
   setCapture({index:null,scenario:validScenario({...emptyScenario(),emptyStart:true,movementsEdited:true,movements:managedMovements.map(entry=>entry.spec)})});
 }
 function selectTrigger(index){
   if(!capturing||capture.target||(index!==null&&!alternatives[index]))return;
   clearScenarioPreview();
   setCapture(previous=>previous&&({index,scenario:validScenario({...previous.scenario,failedPoints:[],ra:[],tp:[],blockedTracks:[],...alternatives[index]})}));
 }
 function finishTrigger(remove=false){
   if(!capturing||capture.target||!auth.userRef.current||operation.current||(!remove&&!canApply))return;
   const {index}=capture;
   if(remove&&index===null)return;
   const {failedPoints,ra,tp,blockedTracks}=capture.scenario;
   const group=normalizeTriggerGroup({failedPoints,ra,tp,blockedTracks});
   applyScenario(current=>{
     const next=[...(current.alternativeTriggers??[])];
     if(remove)next.splice(index,1);
     else next[index??next.length]=group;
     return {...current,alternativeTriggers:normalizeAlternativeTriggers(next,current)};
   });
   setCapture(null);notify(remove?'Alternative Trigger Removed':index===null?'Alternative Trigger Added':'Alternative Trigger Updated');
 }
 const triggerAuthoring={
   active:capturing,canStart:!saving&&!importing,canApply,alternatives,editingIndex:capture?.index,
   viewingTarget:viewMode&&directTarget?.id===activeSavedId,
   directTarget,directTargetName:directTarget?.name,directAction:capture?.action,canStartDraft:!activeSavedId,
   summary:capture?.unavailable||(primaryDuplicate?'Already used as the primary trigger':otherDuplicate?'Already used by another alternative':capture?.error||(selectedKey?triggerSummary(capture.scenario):'')),
   onManageDirect:(group,action)=>startDirectTrigger(directTarget,'diagram',group,action),
   onManageMenuOpenChange:manageTour?onManageMenuOpenChange:undefined,
   onStart:startTrigger,onStartDirect:()=>startDirectTrigger(directTarget,'diagram'),onSelect:selectTrigger,
   onApply:capture?.target?saveDirectTrigger:()=>finishTrigger(),onRemove:()=>finishTrigger(true),onCancel:cancelTrigger,
   onToggleArea:(family,id)=>{if(capturing&&(family==='ra'||family==='tp'))setConditions(s=>({...s,[family]:s[family].includes(id)?s[family].filter(key=>key!==id):[...s[family],id]}));},
 };
 const titleOverride=!aspPreview&&!viewMode&&!capturing&&!alt?draftTitle:null;
 const titleSuggestion=((usesIncidentTitle&&!movements.length)||(matchedByMission&&!newScenario))&&!useSavedMovements&&!titleOverride?suggestion:null;
 const titleEditor=auth.user&&(!activeSaved?.publishedAt||editingPublished)&&!titleSuggestion?.publishedAt&&!aspPreview&&!capturing&&!alt&&!importing&&(!viewMode||activeSaved||titleSuggestion)
   ?{available:!exploring||viewingSavedAlternative||!!titleSuggestion,sourceSuggestion:titleSuggestion,
     value:titleSuggestion?.name??(viewMode?activeSaved?.name:workingTitle),saving,onSave:saveInlineTitle,onBlur:viewMode?null:stageTitle}:null;
 const scenarioName=titleOverride||activeSaved?.name||'Custom Scenario';
 function createViewLink({heading,context,camera}){
   const sharedSpecs=sharedMovements({selected:scenario.movements,suggested:showingSuggestion?suggestedSpecs:null,
     displayed:displayed.services,explicitOnly,independent:!!alt});
   const snapshot={...scenario,movements:sharedSpecs};
   return makeViewLink(location.href,{name:!alt&&aspPreview?aspPreview.name:heading,context,camera,scenario:snapshot,
     original:!alt&&aspPreview?JSON.parse(aspPreview.original):null,
     matchedTrigger:insightTrigger});
 }
 function previewMission(route){if(capturing)return;setPreview(route.id);setModal(null);setMobilePane('canvas');}
 return <TipProvider>{!library.offline&&<LiveCursorOverlay user={auth.user} page={page}/>}<a className="skip" href="#content" onClick={e=>{e.preventDefault();document.querySelector('main')?.focus();}}>Skip to main content</a>
 <div className={'studio-workspace '+(page==='simulator'?'is-editor':'is-catalog')}>
   <StudioHeader library={library} actions={actions} onStartTour={page==='simulator'?undefined:startTour} previewingLocation={!!commandPreview} onCommandHighlight={setHighlightedCommand} appearance={appearance} setAppearance={setAppearance}
     user={auth.user} onlineUsers={auth.onlineUsers} authLoading={auth.loading} onAccount={()=>{if(auth.user){setAccountOpen(true);auth.refreshUsers();}else{pendingLogin.current=null;setLoginOpen(true);}}}/>
   {page==='simulator'?<>
     <nav className="mobile-panes" aria-label="Studio panels">{[['canvas','Canvas',MonitorPlay],['library','Scenarios',Layers3],['inspector','Configure',SlidersHorizontal]].map(([id,label,Icon])=><ActionButton variant="ghost" size="sm" key={id} aria-pressed={mobilePane===id} onClick={()=>setMobilePane(id)}><Icon size={13}/>{label}</ActionButton>)}</nav>
     <StudioPanels scenario={scenario} mobilePane={commandPreview?'canvas':mobilePane} onNew={fresh} onManage={()=>go('saved')} onPublished={()=>go('asp-library')}
       library={<SceneLibrary offline={library.offline} activeSaved={activeSaved} previewTitle={aspPreview?aspPreviewTitle(aspPreview):null} workingTitle={viewMode?null:draftTitle} canManage={!!auth.user} canSave={!!auth.user&&!aspPreview&&!exploring&&!capturing} dirty={dirty} savedCount={saved.length} publishedCount={published.length} libraryLoading={library.loading} libraryError={library.error}
         onNew={fresh} onResumeDraft={previousDraft&&!(library.offline&&previousDraft.editing?.activeId)?resumeDraft:null} onSaveCopy={()=>saveDialog(true)} onManage={()=>go('saved')} onPublished={()=>go('asp-library')}/>}
       inspector={<ScenarioInspector key={timerSession} assessment={result} capturingTrigger={capturing} readOnly={saving||importing} movements={managedMovements} onUpdateMovement={updateMovement} onAddMovements={addMovements} onRemoveMovement={removeMovement}
         missionGlance={missionGlance} onPreviewMission={previewMissionGlance}
         canQueryMissions={canQueryMissions} includeSuggested={scenario.includeSuggested} onIncludeSuggestedChange={aspPreview?undefined:value=>set(s=>({...s,includeSuggested:value}),!!missionQuery?.length)}
         missionLookup={canCheckRoutes?{...usageStatus,records:usageRecords}:undefined}
         scenario={scenario} update={setConditions} resultTitle={result.title} onPreviewPoint={previewPoint} onPreviewArea={previewArea} onShowCanvas={()=>setMobilePane('canvas')}/>}
     >
       <main className="artboard-slot" id="content" tabIndex={-1} ref={canvasRef}><h1 className="sr-only">Line 3 Service Simulator</h1>
         <SimulatorMap planner={planner} setPlanner={setPlanner}
           viewerId={auth.user?.id} touring={!!tourHint} key={sharedView?.token??'workspace'} shareCamera={sharedView?.camera} onCreateViewLink={createViewLink} insightTrigger={insightTrigger} unavailableMovements={unavailableMovements} previewChanges={previewChanges} titleOverride={titleOverride} titleEditor={titleEditor} onStartTour={auth.user?startTour:undefined} scenarioKey={scenarioKey} timerSession={timerSession} workspaceSession={timerSession} scenario={scenario} result={displayed} missionGlance={missionGlance} areaPreview={commandPreview??areaPreview} scenarioName={displayed.title} onPointClick={togglePoint} onStationClick={toggleStation} theme={theme}
           onConditionsChange={setConditions} onModifyPreview={previewSource?()=>editAspPreview():undefined} onExitAspPreview={aspPreview?leaveAspPreview:undefined}
           showTrainMarkers={showTrainMarkers} onTrainMarkersChange={setShowTrainMarkers}
           canUndo={canUndo} canRedo={canRedo} onUndo={undoScenario} onRedo={redoScenario}
           onAddStrandedTrain={addStrandedTrain} onRemoveStrandedTrain={removeStrandedTrain} onMoveStrandedTrain={moveStrandedTrain} onUpdateStrandedTrainId={updateStrandedTrainId}
           triggerAuthoring={triggerAuthoring} onReuseLineup={lineupMatches.length?saveFromDiagram:undefined} exploring={exploring&&!aspPreview} onResetExploration={resetExploration}
           readOnly={saving||importing} viewMode={viewMode} showEditAction={!!auth.user&&!aspPreview&&(!!activeSaved||newScenario||!previewSource?.publishedAt)} onEditScenario={()=>beginEdit()} onSaveScenario={saveFromDiagram} scenarioSaved={viewMode}
           suggestions={showSuggestionChoices?matches:undefined} suggestionId={suggestion?.id} onSuggestionChange={setPreferredSuggestion}
           areaTrigger={showingSuggestion?areaTrigger:undefined}
           conditionLookup={showConditionLookup?{matches:lookupMatches,byArea:!!areaTriggers,related:relatedConditions,loading:library.loading,error:library.error,
             onPreview:!capturing&&!aspPreview?previewLibraryMatch:undefined}:undefined}
           matchedMissionRoutes={!alt&&matchedByMission?matchedMissionRoutes:undefined} routeUsage={!alt&&routeQuery.length?{...usageStatus,results:routeUsage,
             onPreview:(auth.user||library.offline)&&!capturing&&!aspPreview?previewLibraryMatch:undefined}:undefined}
           independentPreview={alt} onReturn={()=>setPreview(null)}/>
       </main>
     </StudioPanels>
   </>:<main className="reference-page" id="content" tabIndex={-1}><ActionButton variant="ghost" size="icon" className="reference-back" aria-label="Back to Simulator" onClick={()=>go('simulator')}><ArrowLeft size={17} aria-hidden/></ActionButton>{page==='saved'||page==='asp-library'?<ScenarioManager offline={library.offline} key={page} published={page==='asp-library'} readOnly={viewMode} items={page==='saved'?saved:published} loading={library.loading} error={library.error} busy={saving} onRefresh={library.refresh} localCount={localPending.length} onImportLocal={importLocalScenarios} importing={importing} activeId={activeSaved?.id} dirty={dirty} onCreate={fresh} onLoad={loadSaved} onEdit={entry=>loadSaved(entry,true)} onAddTrigger={entry=>startDirectTrigger(entry,'library')} onManageTrigger={(entry,group,action)=>startDirectTrigger(entry,'library',group,action)} onManageMenuOpenChange={manageTour?onManageMenuOpenChange:undefined} canEdit={!!auth.user&&page==='saved'} canManagePublished={!!auth.user&&page==='asp-library'} onPublishedAction={requestPublished} onBulkAction={reviewDrafts} onApprove={entry=>reviewDrafts('approve',entry)} onRename={renameScenario} onDuplicate={duplicateScenario} onDelete={requestDelete} onContinue={()=>go('simulator')}/>:<Catalog key={page+'-'+catalog.key} page={page} initialQuery={catalog.q} openDetail={catalog.detail} addArea={addArea}/>}</main>}
 </div>
 {tourHint&&<ScenarioTourHint tour={tourHint} onClose={()=>setTour(null)}/>}
 {modal==='assessment'&&<Dialog title="Service assessment" eyebrow={scenarioName} close={()=>setModal(null)} wide><ResultPanel result={workingDisplay} onPreview={previewMission} edit={beginEdit}/></Dialog>}
 {drawer&&!viewMode&&!capturing&&!saving&&!importing&&<Controls scenario={scenario} update={setConditions} initial={drawer} close={()=>setDrawer(null)}/>}
 {removingTrigger&&auth.user&&<Dialog title="Remove alternative trigger?" eyebrow={capture.target.name} busy={saving} close={closeTriggerRemoval}>
   <div className="dialog-body">
     <p>Remove <strong>{triggerSummary(capture.original)}</strong> from the alternative triggers for <strong>{capture.target.name}</strong>?</p>
     {(capture.unavailable||capture.error)&&<p role="alert">{capture.unavailable||capture.error}</p>}
     <div className="form-actions">
       <ActionButton variant="ghost" type="button" data-tour="cancel-remove-trigger" autoFocus disabled={saving} onClick={closeTriggerRemoval}>Cancel</ActionButton>
       <ActionButton variant="outline" type="button" data-tour="confirm-remove-trigger" className="scenario-delete-confirm" disabled={saving||!!capture.unavailable} onClick={saveDirectTrigger}>
         <Trash2 size={15} aria-hidden/>{saving?'Removing…':'Remove trigger'}
       </ActionButton>
     </div>
   </div>
 </Dialog>}
 {modal==='match-trigger'&&auth.user&&<MatchingTriggerDialog matches={reviewMatches} trigger={reviewTrigger} busy={saving}
   onSave={submitMatchingTrigger} onCreate={()=>setModal('save')} onCancel={()=>{pendingSwitch.current=null;setModal(null);}}/>}
 {modal==='published-tan'&&tanRequest&&auth.user&&<PublishedTanPanel key={tanRequest.challenge.tan} request={tanRequest}
   onCancel={()=>{setTanRequest(null);setModal(null);}} onFinish={finishPublished}/>}
 {modal==='review-drafts'&&review&&auth.user&&<Dialog busy={saving} title={review.action==='delete'?'Delete all unpublished scenarios?':review.entry?'Publish this ASP?':'Publish all unpublished scenarios?'} close={()=>{if(!saving)setModal(null);}}>
   <div className="dialog-body"><p>{review.entry?'Approve “'+review.entry.name+'” and move it to the ASP Library for everyone to view?':
     review.action==='delete'?'Delete all '+review.summary.count+' unpublished scenarios for everyone? Published ASPs stay in the ASP Library.':
     'Approve all '+review.summary.count+' unpublished scenarios and move them to the ASP Library for everyone to view?'}</p>
     <div className="form-actions"><ActionButton variant="outline" disabled={saving} onClick={()=>setModal(null)}>Cancel</ActionButton>
       <ActionButton variant={review.action==='delete'?'outline':'primary'} className={review.action==='delete'?'scenario-delete-confirm':undefined}
         disabled={saving} onClick={confirmDrafts}>{saving?'Working…':review.action==='delete'?'Delete all drafts':'Approve and publish'}</ActionButton></div>
   </div></Dialog>}
 {modal==='delete'&&deleteTarget&&auth.user&&<Dialog title="Delete Scenario?" close={()=>setModal(null)}><div className="dialog-body"><p>Remove “{deleteTarget.name}” from Unpublished Scenarios for everyone?</p><div className="form-actions"><ActionButton variant="outline" onClick={()=>setModal(null)}>Cancel</ActionButton><ActionButton variant="outline" className="scenario-delete-confirm" disabled={saving} onClick={deleteScenario}><Trash2 size={15} aria-hidden/>Delete Scenario</ActionButton></div></div></Dialog>}
 {modal==='unsaved'&&<Dialog title="Unsaved Changes" eyebrow="UNPUBLISHED SCENARIOS" close={()=>{pendingSwitch.current=null;setModal(null);}}><div className="dialog-body"><p>{aspPreview?'Discard this preview and leave the working scenario?':auth.user?'Save your changes before opening another scenario?':'Discard your simulator changes before opening another scenario?'}</p><div className="form-actions scenario-switch-actions"><ActionButton variant="ghost" onClick={()=>{pendingSwitch.current=null;setModal(null);}}>Cancel</ActionButton><ActionButton variant="outline" onClick={()=>{const next=pendingSwitch.current;pendingSwitch.current=null;setModal(null);next?.();}}>Discard Changes</ActionButton>{!library.offline&&!aspPreview&&<ActionButton onClick={()=>saveDialog(false,pendingSwitch.current)}>{auth.user?'Save and Continue':'Sign In to Save'}</ActionButton>}</div></div></Dialog>}
 {modal==='save'&&auth.user&&<Dialog title={saveIntent?.kind==='metadata'?'Edit Scenario Details':saveIntent?.id?'Save Changes':'Save Scenario'}
   eyebrow="UNPUBLISHED SCENARIOS" close={()=>{pendingSwitch.current=null;setModal(null);}}>
   <form onSubmit={save} className="dialog-body">
     <label className="form-field">Scenario Name<input data-tour="scenario-name" autoFocus required maxLength={90} value={name} onChange={e=>setName(e.target.value)} placeholder="Name this scenario"/></label>
     <label className="form-field scenario-description-field">Notes <span className="subcopy">Optional</span><textarea maxLength={600} rows={3} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Add context for your team or your next session"/></label>
     {saveIntent?.configuration&&<div className="form-field"><span>Primary Trigger</span><p className="subcopy">{triggerSummary(saveIntent.configuration)}</p>{saveIntent.configuration.alternativeTriggers.map((group,index)=><p key={conditionKey(group)} className="subcopy">Alternative {index+1} · {triggerSummary(group)}</p>)}</div>}
     <p className="subcopy">Saved online for everyone to view. Signed-in editors can update, rename, or delete this scenario.</p>
     <div className="form-actions">
       <ActionButton variant="ghost" type="button" onClick={()=>{pendingSwitch.current=null;setModal(null);}}>Cancel</ActionButton>
       <ActionButton type="submit" data-tour="confirm-scenario" disabled={!name.trim()||saving}><Save size={15}/>{saving?'Saving…':saveIntent?.id?'Save Changes':'Save'}</ActionButton>
     </div>
   </form>
 </Dialog>}
 {modal==='guide'&&<Dialog title="Workspace Guide" eyebrow="LINE 3 STUDIO" close={()=>setModal(null)}><div className="dialog-body fields"><Guide n="1" title="Choose the disruption" copy="Click a point on the diagram, or use the inspector to select failures, RA and TP Keys, and station track blockages."/><Guide n="2" title="Inspect the movement" copy="Switch between compact and full line. Use workspace search to open Service Assessment for the suggested service, excluded missions and source evidence."/><Guide n="3" title="Keep or share the scenario" copy="Sign in to save a scenario to Unpublished Scenarios. Choose Download GIF, then Compact GIF or Full Line GIF. You can download a looping GIF even before saving or while paused."/><p className="notice">Possession limits, stopping clearances and mission availability require operational confirmation.</p></div></Dialog>}
 {auth.canSignIn?<LoginPanel open={loginOpen} onClose={()=>{pendingLogin.current=null;setLoginOpen(false);}} onLogin={signIn}/>:loginOpen&&<Dialog title="Sign In" close={()=>setLoginOpen(false)}><div className="dialog-body"><p>Open the dashboard to sign in and manage unpublished scenarios.</p><a className="plain-button" href={secureDashboard} target="_blank" rel="noreferrer">Open Dashboard</a></div></Dialog>}
 <AccountPanel open={accountOpen&&!!auth.user} onClose={()=>setAccountOpen(false)} user={auth.user} onlineUsers={auth.onlineUsers}
   users={auth.users} loading={auth.usersLoading} error={auth.usersError} onRefresh={auth.refreshUsers}
   onCreate={auth.createUser} onUpdate={auth.updateUser} onDelete={auth.deleteUser} onLogout={signOut}/>
 </TipProvider>;
}
function Guide({n,title,copy}){return <div className="guide"><b>{n}</b><div><h3>{titleCase(title)}</h3><p>{copy}</p></div></div>;}
try{localStorage.removeItem('line3-studio:hiddenPresets');}catch{ /* Browser storage is optional. */ }
redirectLegacyLibrary();
createRoot(document.getElementById('root')).render(<MotionConfig reducedMotion="user" transition={{duration:0.16,ease:EASE_OUT}}><NotificationProvider><Shell/></NotificationProvider></MotionConfig>);
