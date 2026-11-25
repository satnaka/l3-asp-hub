import { useEffect, useId, useLayoutEffect, useMemo, useState } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { autoUpdate, flip, FloatingPortal, offset, shift, useFloating } from '@floating-ui/react';
import { BookOpen, FilePlus2, ListPlus, Pencil, X } from 'lucide-react';
import { ActionButton } from './ProUI';
import './ScenarioTour.css';

const tours = [
  { kind:'create', title:'Create a scenario', Icon:FilePlus2 },
  { kind:'trigger', title:'Add an alternative trigger', Icon:ListPlus },
  { kind:'manage', title:'Edit or remove an alternative trigger', Icon:Pencil },
];

export function ScenarioTourMenu({ onStart }) {
  return <Menu>
    <MenuButton as={ActionButton} type="button" variant="ghost" size="icon" className="bar-tool"
      aria-label="Scenario tours" title="Scenario tours"><BookOpen size={15} aria-hidden/></MenuButton>
    <MenuItems anchor="bottom end" portal modal={false} className="scenario-tour-menu" aria-label="Scenario tours">
      {tours.map(({kind,title,Icon})=><MenuItem key={kind} as="button" type="button" onClick={()=>onStart(kind)}>
        <Icon size={15} aria-hidden/>{title}
      </MenuItem>)}
    </MenuItems>
  </Menu>;
}

const libraryTab = '.mobile-panes button:nth-child(2)';
const canvasTab = '.mobile-panes button:first-child';
const steps = {
  create:{
    start:{number:1, title:'Start a new scenario', text:'Choose New Scenario to open a blank diagram.', anchor:'new-scenario'},
    conditions:{number:2, title:'Build your scenario', text:'Choose a point, platform, RA or TP, add a Mission ID or shuttle, or mark a stranded train.', anchor:'diagram'},
    save:{number:3, title:'Save the scenario', text:'Keep adjusting the diagram if you like. Choose Save Scenario on its toolbar when you’re ready.', anchor:'save-scenario'},
    name:{number:4, title:'Name your scenario', text:'Enter a name and choose Save. Your scenario will appear in Unpublished Scenarios.', anchor:'scenario-name'},
  },
  trigger:{
    start:{number:1, title:'Choose a saved ASP', text:'Choose Add trigger on the ASP you want to update.', anchor:'add-trigger'},
    conditions:{number:2, title:'Choose the alternative conditions', text:'Select the points, platforms, RA or TP that should also suggest this ASP.', anchor:'diagram'},
    save:{number:3, title:'Save the alternative', text:'Choose Save trigger. The ASP keeps its original trigger and train movements.', anchor:'save-trigger'},
  },
  manage:{
    start:{number:1, title:'Open the alternatives', text:'Choose Manage triggers on the diagram or the + count beside an ASP’s primary trigger in the library.', anchor:'manage-trigger'},
    choose:{number:2, title:'Choose an alternative', text:'Find its conditions, then choose Edit or Remove. The primary trigger stays in place.', anchor:'choose-alternative'},
    conditions:{number:3, title:'Edit the conditions', text:'Select or clear points, platforms, RA or TP on the diagram to change this alternative.', anchor:'diagram'},
    save:{number:4, title:'Save the edited trigger', text:'Choose Save trigger to apply the edited conditions, or Cancel trigger to discard your edit.', anchor:'save-trigger'},
    confirm:{number:3, title:'Review the removal', text:'Choose Remove trigger to remove this alternative, or Cancel to keep it. The primary trigger and train movements stay in place.', anchor:'confirm-remove-trigger'},
    unavailable:{title:'Choose another alternative', text:'Close this action with Cancel, then reopen the ASP’s alternatives to see the latest conditions.', anchor:'cancel-remove-trigger'},
  },
};

function visibleElement(selector) {
  return [...document.querySelectorAll(selector)].find(element=>{
    const box=element.getBoundingClientRect();
    return box.width>0 && box.height>0 && box.bottom>0 && box.right>0 && box.top<window.innerHeight && box.left<window.innerWidth
      && getComputedStyle(element).visibility!=='hidden';
  });
}

function locateStep(kind, step, libraryState, targetId) {
  const guide=steps[kind][step];
  const enteringLibrary=(kind==='manage' || kind==='trigger') && step==='start';
  if(enteringLibrary){
    if(libraryState==='error')return {node:visibleElement('.sm-refresh'),text:'Choose Retry loading scenarios to load the ASP library.'};
    if(libraryState==='loading')return {node:visibleElement('.scenario-manager-head'),text:'Your saved ASPs are loading.'};
    if(libraryState==='empty')return {node:visibleElement('.scenario-manager-head'),text:kind==='manage'?'Create an ASP and add its first alternative trigger, then replay this tour.':'Save a scenario first, then replay this tour to add its alternative trigger.'};
    if(libraryState==='no-alternatives')return {node:visibleElement('[data-tour="add-trigger"]')||visibleElement('.scenario-manager-head'),text:'Choose Add trigger to save an ASP’s first alternative, then replay this tour.'};
  }
  const forEntry=kind==='manage' && step==='choose' && targetId ? '[data-tour-entry="'+CSS.escape(targetId)+'"]' : '';
  const node=visibleElement('[data-tour="'+guide.anchor+'"]'+forEntry);
  if(node && kind==='manage' && step==='start'){
    const text=node.closest('.sm-row') ? 'Choose the + count beside the primary trigger for the ASP you want to update.' : 'Choose Manage triggers beside Add trigger on the diagram.';
    return {node,text};
  }
  if(node)return {node,text:guide.text};
  if(kind==='manage' && step==='unavailable')return {node:visibleElement('.l3-saved-trigger [aria-label="Cancel trigger"]'),text:guide.text};
  if(enteringLibrary){
    const search=visibleElement('input[aria-label="Search Unpublished Scenarios"]');
    if(search){
      const text=kind==='manage' ? 'Find an ASP with a + count beside its primary trigger.' : 'Find a saved ASP in the list and choose Add trigger.';
      return {node:search,text:search.value?'Clear or change your search. '+text:text};
    }
  }
  if(kind==='create' && step==='start'){
    const tab=visibleElement(libraryTab);
    if(tab)return {node:tab,text:'Open Scenarios, then choose New Scenario.'};
  }
  if(step==='conditions' || step==='save'){
    const tab=visibleElement(canvasTab+'[aria-pressed="false"]');
    if(tab)return {node:tab,text:'Open Canvas to continue on the diagram.'};
  }
  return {node:null,text:guide.text};
}

function useTourLocation(kind, step, libraryState, targetId) {
  const [location,setLocation]=useState({node:null,text:''});
  useLayoutEffect(()=>{
    let frame=0;
    function refresh(){
      const next=locateStep(kind,step,libraryState,targetId);
      setLocation(previous=>previous.node===next.node && previous.text===next.text?previous:next);
    }
    function schedule(){
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;refresh();});
    }
    refresh();
    const observer=new MutationObserver(schedule);
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,
      attributeFilter:['hidden','data-pane','data-left-collapsed','data-right-collapsed','aria-pressed','data-tour']});
    window.addEventListener('resize',schedule);
    document.addEventListener('scroll',schedule,true);
    return ()=>{
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize',schedule);
      document.removeEventListener('scroll',schedule,true);
    };
  },[kind,step,libraryState,targetId]);
  return location;
}

function ActiveTourHint({ tour, onClose }) {
  const {kind,step,libraryState,targetId}=tour;
  const {node,text}=useTourLocation(kind,step,libraryState,targetId);
  const guide=steps[kind][step], description=useId();
  const dialog=node?.closest('[role="dialog"][aria-modal="true"]');
  const reference=useMemo(()=>{
    if(kind==='manage' && dialog)return node.closest('.studio-dialog')||node;
    if(kind==='manage' && step==='conditions' && node?.dataset.tour==='diagram')
      return node.closest('.l3-stage')||node;
    if(step!=='choose' || !node || !targetId)return node;
    const opener=document.querySelector('[data-tour="manage-trigger"][data-tour-entry="'+CSS.escape(targetId)+'"][aria-expanded="true"]');
    if(!opener)return node;
    // Leave the expanded button and its list together in the available space.
    return {contextElement:node,getBoundingClientRect(){
      const list=node.getBoundingClientRect(), button=opener.getBoundingClientRect();
      const left=Math.min(list.left,button.left), top=Math.min(list.top,button.top);
      return new DOMRect(left,top,Math.max(list.right,button.right)-left,Math.max(list.bottom,button.bottom)-top);
    }};
  },[kind,dialog,node,step,targetId]);
  const {refs,floatingStyles,isPositioned}=useFloating({
    placement:step==='start'||step==='confirm'?'bottom-start':step==='conditions'||step==='choose'?'top-start':'top',
    strategy:'fixed',elements:{reference},whileElementsMounted:autoUpdate,
    middleware:[offset(9),flip({padding:10}),shift({padding:10})],
  });
  useEffect(()=>{
    if(!node)return;
    node.setAttribute('data-scenario-tour-target','');
    const existing=node.getAttribute('aria-describedby');
    node.setAttribute('aria-describedby',[existing,description].filter(Boolean).join(' '));
    return ()=>{
      node.removeAttribute('data-scenario-tour-target');
      const ids=(node.getAttribute('aria-describedby')||'').split(' ').filter(id=>id && id!==description);
      if(ids.length)node.setAttribute('aria-describedby',ids.join(' '));
      else node.removeAttribute('aria-describedby');
    };
  },[node,description]);
  useEffect(()=>{
    function escape(event){
      if(event.key!=='Escape' || event.defaultPrevented || event.isComposing)return;
      if(step==='choose' && event.target.closest?.('[data-tour="manage-trigger"][aria-expanded="true"]'))return;
      const otherOverlay=event.target.closest?.('[role="menu"],[role="listbox"],[role="dialog"],select');
      if(otherOverlay && otherOverlay!==dialog)return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    document.addEventListener('keydown',escape,true);
    return ()=>document.removeEventListener('keydown',escape,true);
  },[onClose,dialog,step]);

  const stepLabel=kind==='manage'
    ? 'Manage alternatives'+(guide.number?' · Step '+guide.number:'')
    : (kind==='create'?'Create a scenario':'Alternative trigger')+' · '+guide.number+' of '+(kind==='create'?4:3);
  let instruction=text||guide.text;
  if(kind==='trigger' && step==='save' && tour.targetName && node?.dataset.tour==='save-trigger')
    instruction='Choose Save trigger to update '+tour.targetName+'. Its original trigger and train movements stay in place.';
  if(kind==='manage' && step==='save' && tour.targetName && node?.dataset.tour==='save-trigger')
    instruction='Choose Save trigger to update this alternative in '+tour.targetName+', or Cancel trigger to discard your edit.';
  if(kind==='manage' && step==='conditions' && node?.dataset.tour==='diagram' && tour.originalSummary?.length<=52)
    instruction='You’re editing '+tour.originalSummary+'. Select or clear points, platforms, RA or TP to change its conditions.';
  return <FloatingPortal root={dialog||undefined}>
    <aside className="scenario-tour-hint" data-tour-kind={kind} data-tour-step={step}
      data-unanchored={!node||undefined} ref={refs.setFloating}
      style={node?{...floatingStyles,visibility:isPositioned?'visible':'hidden'}:undefined} aria-label="Scenario tour">
      <div className="scenario-tour-copy" role="status" aria-live="polite" aria-atomic="true">
        <span className="scenario-tour-step">{stepLabel}</span>
        <h3>{guide.title}</h3>
        <p id={description}>{instruction}</p>
      </div>
      <ActionButton type="button" variant="ghost" size="icon" className="scenario-tour-dismiss" aria-label="Dismiss tour"
        title="Dismiss tour" onClick={onClose}><X size={14} aria-hidden/></ActionButton>
    </aside>
  </FloatingPortal>;
}

export function ScenarioTourHint({ tour, onClose }) {
  return tour && steps[tour.kind]?.[tour.step]?<ActiveTourHint tour={tour} onClose={onClose}/>:null;
}
