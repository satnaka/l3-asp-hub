import { useEffect, useId, useLayoutEffect, useState } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { autoUpdate, flip, FloatingPortal, offset, shift, useFloating } from '@floating-ui/react';
import { BookOpen, FilePlus2, ListPlus, X } from 'lucide-react';
import { ActionButton } from './ProUI';
import './ScenarioTour.css';

const tours = [
  { kind:'create', title:'Create a scenario', Icon:FilePlus2 },
  { kind:'trigger', title:'Add an alternative trigger', Icon:ListPlus },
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
};

function visibleElement(selector) {
  return [...document.querySelectorAll(selector)].find(element=>{
    const box=element.getBoundingClientRect();
    return box.width>0 && box.height>0 && box.bottom>0 && box.right>0 && box.top<window.innerHeight && box.left<window.innerWidth
      && getComputedStyle(element).visibility!=='hidden';
  });
}

function locateStep(kind, step, libraryState) {
  const guide=steps[kind][step];
  if(kind==='trigger' && step==='start'){
    if(libraryState==='error')return {node:visibleElement('.sm-refresh'),text:'Choose Retry loading scenarios to load the ASP library.'};
    if(libraryState==='loading')return {node:visibleElement('.scenario-manager-head'),text:'Your saved ASPs are loading.'};
    if(libraryState==='empty')return {node:visibleElement('.scenario-manager-head'),text:'Save a scenario first, then replay this tour to add its alternative trigger.'};
  }
  const node=visibleElement('[data-tour="'+guide.anchor+'"]');
  if(node)return {node,text:guide.text};
  if(kind==='trigger' && step==='start'){
    const search=visibleElement('input[aria-label="Search Unpublished Scenarios"]');
    if(search)return {node:search,text:search.value?'Clear or change the search to find your ASP, then choose Add trigger.':'Find a saved ASP in the list and choose Add trigger.'};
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

function useTourLocation(kind, step, libraryState) {
  const [location,setLocation]=useState({node:null,text:''});
  useLayoutEffect(()=>{
    let frame=0;
    function refresh(){
      const next=locateStep(kind,step,libraryState);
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
  },[kind,step,libraryState]);
  return location;
}

function ActiveTourHint({ tour, onClose }) {
  const {kind,step,libraryState}=tour;
  const {node,text}=useTourLocation(kind,step,libraryState);
  const guide=steps[kind][step], description=useId();
  const dialog=node?.closest('[role="dialog"]');
  const {refs,floatingStyles,isPositioned}=useFloating({
    placement:step==='conditions'?'top-start':step==='start'?'bottom-start':'top',
    strategy:'fixed',elements:{reference:node},whileElementsMounted:autoUpdate,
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
      const otherOverlay=event.target.closest?.('[role="menu"],[role="listbox"],[role="dialog"],select');
      if(otherOverlay && otherOverlay!==dialog)return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    document.addEventListener('keydown',escape,true);
    return ()=>document.removeEventListener('keydown',escape,true);
  },[onClose,dialog]);

  const total=kind==='create'?4:3;
  const instruction=kind==='trigger' && step==='save' && tour.targetName && node?.dataset.tour==='save-trigger'
    ? 'Choose Save trigger to update '+tour.targetName+'. Its original trigger and train movements stay in place.'
    : text||guide.text;
  return <FloatingPortal root={dialog||undefined}>
    <aside className="scenario-tour-hint" data-tour-kind={kind} data-tour-step={step}
      data-unanchored={!node||undefined} ref={refs.setFloating}
      style={node?{...floatingStyles,visibility:isPositioned?'visible':'hidden'}:undefined} aria-label="Scenario tour">
      <div className="scenario-tour-copy" role="status" aria-live="polite" aria-atomic="true">
        <span className="scenario-tour-step">{kind==='create'?'Create a scenario':'Alternative trigger'} · {guide.number} of {total}</span>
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
