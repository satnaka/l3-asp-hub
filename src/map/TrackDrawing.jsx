import React from 'react';
import './status.css';
import {StrandedTrainLabel} from './StrandedTrainLabel.jsx';
import { D1_POCKET_END_X } from '../domain/routes.js';
import { pointById, stationX } from '../domain/network.js';
import { getEditableTrackBlocks } from '../domain/simulatorEngine.js';
import { HEIGHT, displayStationX, stationBadges, lines, railY, svgPath, trainColor, routePose } from './geometry.js';
import { MARKER_CENTER_Y, MARKER_HEIGHT, markerWidth } from './trainMarkers.js';
import { protectionAreaBounds } from './protectionAreas.js';

function chevrons(route, avoid, color) {
  const list=[];
  const points=route.path.points;
  for(let i=1;i<points.length;i++) {
    const [x1,y1]=points[i-1], [x2,y2]=points[i];
    const d=Math.hypot(x2-x1,y2-y1);
    if(d<60)continue;
    const dx=(x2-x1)/d, dy=(y2-y1)/d;
    const count=Math.max(1,Math.round(d/250));
    for(let j=1;j<=count;j++){
      const u=j/(count+1);
      let x=x1+u*(x2-x1),y=y1+u*(y2-y1);
      if(y1===y2&&avoid.some(p=>Math.abs(p-x)<20))x+=dx*23;
      if(y1===y2&&avoid.some(p=>Math.abs(p-x)<10))continue;
      const l=5,b=3;
      list.push(<path key={i+'-'+j} d={svgPath([[x-l*dx-b*dy,y-l*dy+b*dx],[x,y],[x-l*dx+b*dy,y-l*dy-b*dx]])}
        stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" />);
    }
  }
  return list;
}

export function TrackDrawing({scene,colors:c,onPointClick,onStationClick,onInterstationContextMenu,onStrandedTrainContextMenu,onUpdateStrandedTrainId,strandedTrainInteraction,showPoints=true,exportLabel,studio=false,pulseStrength=0}) {
  const {x,scenario}=scene;
  const compactLabel=studio&&scene.condensed;
  const stationWidth=compactLabel?32:42;
  const failed=new Set(scenario.failedPoints||[]);
  const selectedPlatforms=new Set(getEditableTrackBlocks(scenario).map(b=>b.station+'-'+b.track));
  const platformX=(s,t)=>x(displayStationX(s,t));
  const point=(id)=>[x(pointById[id].x),railY(pointById[id].track)];
  const visible=new Set(scene.points.map(p=>p.id));
  const activePoint=new Map(scene.routes.filter(r=>r.path&&!r.service.glance).flatMap(r=>r.service.points.map(id=>[id,c[r.color]])));
  const gap=scene.serviceGap;

  const xyStations=scene.stations.flatMap(s=>[platformX(s,1),platformX(s,2)]);
  const avoid=[...xyStations,...scene.points.map(p=>x(p.x))];
  const label={fontFamily:'Geist Variable, Geist, Arial, sans-serif',textAnchor:'middle',fill:c.ink};
  const mono={fontFamily:'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',textAnchor:'middle',fill:c.subtle};
  const layers={pointerEvents:'none'};
  const head=exportLabel?.height||0;
  const preview=scene.areaPreview;
  const previewColor=preview?.type==='ra'?c.fail:c.amber;
  return <svg className="l3-svg" xmlns="http://www.w3.org/2000/svg" width={scene.width} height={HEIGHT+head}
    viewBox={'0 0 '+scene.width+' '+(HEIGHT+head)} aria-label={'Line 3 track diagram. Track 2 above Track 1.'+(onPointClick||onStationClick?' Select a point to toggle a failure or a station box to toggle its track blockage.':'')}>
    {!studio&&<rect width="100%" height="100%" fill={c.paper}/>}
    {exportLabel&&<g fontFamily={label.fontFamily}>
      <text x="20" y="23" fontSize="14" fontWeight="700" fill={c.ink}>{exportLabel.title}</text>
      {exportLabel.detailLines.map((line,i)=><text key={i} x="20" y={45+i*16} fontSize="12" fill={c.subtle}>{line}</text>)}
      {exportLabel.legend?.map((item,i)=><g key={i}>
        {item.markerCode
          ? <TrainMarker code={item.markerCode} x={item.x+markerWidth(item.markerCode)/2} y={item.y-4} color={item.color} ink={c.paper}/>
          : <rect x={item.x} y={item.y-7} width="8" height="4" rx="2" fill={item.color}/>}
        <text x={item.x+item.lead} y={item.y} fontSize="12" fill={c.ink}>{item.text}</text>
      </g>)}
      {exportLabel.note&&<text x="20" y={head-17} fontSize="12" fill={c.ink}>{exportLabel.note}</text>}
    </g>}
    <g transform={'translate(0 '+head+')'}>
      {scene.areas.map(a=>{
        const bounds=protectionAreaBounds(a,x),color=a.type==='ra'?c.fail:c.amber;
        return <g key={a.type+a.id} {...layers} data-protection-area={a.type.toUpperCase()+a.id}>
          <rect {...bounds} fill={color} fillOpacity=".06"/>
          <rect {...bounds} className={studio?'l3-protection-pulse':undefined} fill="none" stroke={color} strokeWidth="1.2" strokeDasharray="6 4" opacity={.7+.3*pulseStrength}/>
          <text {...mono} x={(x(a.start)+x(a.end))/2} y={a.type==='ra'?13:281} fontSize="10" fontWeight="700" fill={color}>{a.type.toUpperCase()}{a.id}</text>
        </g>;
      })}
      {preview&&<g {...layers} data-area-preview={preview.type.toUpperCase()+preview.id} data-command-preview={scene.commandPreview?.type===preview.type||undefined} role="img" aria-label={preview.type.toUpperCase()+preview.id+' Coverage Preview'}>
        <rect {...protectionAreaBounds(preview,x)} fill={previewColor} fillOpacity=".06" stroke={previewColor} strokeWidth="1.2" strokeDasharray="6 4"/>
        {!scene.areas.some(area=>area.type===preview.type&&area.id===preview.id)&&<text {...mono} x={(x(preview.start)+x(preview.end))/2} y={preview.type==='ra'?13:281} fontSize="10" fontWeight="700" fill={previewColor}>{preview.type.toUpperCase()+preview.id}</text>}
        <title>Coverage Preview · Click the Key to Activate</title>
      </g>}
      {scene.stations.map(s=><g key={s} {...layers} data-station-guides={s}>
        {stationBadges(s).flatMap(b=>b.tracks.map(t=>{
          const above=b.y<railY(t);
          return <line key={t} x1={x(b.x)+(b.offsetX||0)} y1={b.y+(above?1:-1)*(b.central?15:13)} x2={platformX(s,t)} y2={railY(t)+(above?-5:5)} stroke={c.edge} strokeDasharray="2 4"/>;
        }))}
      </g>)}
      {[2,1].map(t=><g key={t} {...layers}>
        <line x1={x(14)} x2={x(1882)} y1={railY(t)} y2={railY(t)} stroke={c.rail} strokeWidth="3.5" strokeLinecap="round"/>
        <text {...mono} x={compactLabel?28:38} y={railY(t)+4} fontSize={compactLabel?9:10} fontWeight="700" letterSpacing=".55">Track {t}</text>
      </g>)}
      {lines.filter(l=>l.every(id=>visible.has(id))).map(ids=><path {...layers} key={ids[0]} d={svgPath(ids.map(point))} fill="none" stroke={c.rail} strokeWidth="2.8" strokeLinejoin="round"/>)}
      {visible.has('P09')&&<line x1={x(D1_POCKET_END_X)} x2={point('P09')[0]} y1="148" y2="148" stroke={c.rail} strokeWidth="2.8"/>}
      {visible.has('P19')&&<path d={svgPath([point('P19'),[x(1280),206],[x(1328),206],point('P21')])} fill="none" stroke={c.rail} strokeWidth="2.8"/>}
      {gap&&<g data-service-gap={gap.from+'-'+gap.to} aria-hidden="true" {...layers}>
        {gap.tracks.map(t=><g key={t}>
          <line x1={platformX(gap.from,t)} x2={platformX(gap.to,t)} y1={railY(t)} y2={railY(t)} stroke={c.paper} strokeWidth="5"/>
          <line x1={platformX(gap.from,t)} x2={platformX(gap.to,t)} y1={railY(t)} y2={railY(t)} stroke={c.rail} strokeWidth="3.5" strokeDasharray="4 5" strokeLinecap="round"/>
        </g>)}

      </g>}
      {scene.breaks.map(v=><g key={v} {...layers}><text {...mono} x={v} y="150" fontSize="16" letterSpacing="2">···</text><title>Intermediate stations omitted in compact view</title></g>)}
      {onInterstationContextMenu&&scene.interstationSegments.map(segment=>{
        const openMenu=event=>{
          event.preventDefault();event.stopPropagation();onInterstationContextMenu(event,segment);
        };
        const inset=Math.min(2,(segment.x2-segment.x1)/8);
        return <rect key={segment.from+'-'+segment.to+'-'+segment.track} className="l3-interstation-hit"
          data-interstation-segment={segment.from+'-'+segment.to+'-'+segment.track}
          x={segment.x1+inset} width={Math.max(1,segment.x2-segment.x1-2*inset)} y={segment.y-8} height="16"
          fill="transparent" pointerEvents="all" role="button" tabIndex="0"
          aria-haspopup="dialog" aria-label={'Add Train Between '+segment.from+' and '+segment.to+' on Track '+segment.track}
          onContextMenu={openMenu} onKeyDown={event=>{
            if(['Enter',' ','ContextMenu'].includes(event.key)||(event.shiftKey&&event.key==='F10')){
              event.preventDefault();event.stopPropagation();if(!event.repeat)onInterstationContextMenu(event,segment);
            }
          }}/>;
      })}
      {scene.points.map(p=>{
        const px=x(p.x),py=railY(p.track),selected=failed.has(p.id);
        const neighbor=compactLabel&&scene.points.some(q=>q.track===p.track&&q.x<p.x&&px-x(q.x)<19);
        const labelY=(p.track===1?py+22:py-13)+(neighbor?(p.track===1?9:-9):0);
        return <g key={p.id} data-point={studio?p.id:undefined} data-command-preview={scene.commandPreview?.type==='point'&&scene.commandPreview.id===p.id||undefined} role={onPointClick?'button':undefined} tabIndex={onPointClick?0:undefined}
          className={'l3-point'+(selected?' is-failed':'')} aria-pressed={onPointClick?selected:undefined} aria-label={onPointClick?p.id+' '+(selected?'failed, remove failure':'mark point failed')+' at '+p.station:p.id+(selected?' Failed':'')+' at '+p.station}
          onClick={onPointClick?()=>onPointClick(p.id):undefined}
          onKeyDown={onPointClick?e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();onPointClick(p.id);}}:undefined}>
          <title>{p.id+' · '+p.station+(onPointClick?' · '+(selected?'Remove Failure':'Mark Point Failed'):selected?' · Failed':'')}</title>
          {onPointClick&&<>
            <circle className="l3-point-hit" cx={px} cy={py} r="12" fill="transparent"/>
            {(showPoints||selected)&&<rect x={px-12} y={labelY-10} width="24" height="13" fill="transparent"/>}
          </>}
          {selected&&<circle className={studio?'l3-alert-pulse':undefined} cx={px} cy={py} r="12" fill="none" stroke={c.fail} strokeWidth="3" opacity={pulseStrength}/>}
          <circle className="l3-point-ring" cx={px} cy={py} r="9" fill={selected?c.failBg:c.badge} stroke={selected?c.fail:c.route} strokeWidth="1.7" opacity={selected?1:0}/>
          <circle className="l3-point-dot" cx={px} cy={py} r={selected?4.3:3.4} fill={selected?c.fail:activePoint.get(p.id)||c.rail} />
          {(showPoints||selected)&&<text {...mono} x={px} y={labelY} className="l3-point-label" fontSize={compactLabel?9.5:10.5} fontWeight={selected?800:600} fill={selected?c.fail:c.subtle}>{p.id}</text>}
        </g>;
      })}
      {/* Paint service paths over the turnout markers. Pointer events pass through to the point controls. */}
      {scene.routes.map(r=><g key={r.service.id} {...layers} data-service-route={r.service.id}
        data-mission-glance={r.service.glance?r.service.mission:undefined}>
        {r.path?<><path className={r.service.glance?'l3-glance-route':undefined} d={svgPath(r.path.points)} stroke={c[r.color]} strokeWidth={r.service.glance?3.6:4.8} strokeDasharray={r.service.glance?'9 7':undefined} strokeLinejoin="round" strokeLinecap="round" fill="none"/>{!r.service.glance&&chevrons(r,avoid,c[r.color])}</>:
          (r.service.spans||[]).map((s,i)=><line key={i} x1={x(s.start)} x2={x(s.end)} y1={railY(s.track)} y2={railY(s.track)} stroke={c[r.color]} strokeWidth="4" strokeDasharray="5 7"/>)}
      </g>)}
      {scene.stations.map(s=><g key={s} {...layers}>
        {stationBadges(s).map(b=>{
          const central=!!b.central,bx=x(b.x)+(b.offsetX||0),by=b.y,t=b.tracks[0];
          const badgeHeight=central?26:22;
          const affected=b.tracks.filter(track=>scene.outages.has(s+'-'+track)),block=affected.length>0;
          const selected=selectedPlatforms.has(s+'-'+t);
          const handler=onStationClick;
          const activate=()=>handler?.(s,t);
          return <g key={t} data-station-badge={s} data-platform-badge={s+'-'+t} data-command-preview={scene.commandPreview?.type==='platform'&&scene.commandPreview.station===s&&scene.commandPreview.track===t||undefined} data-central-station={central||undefined}
            className={handler?'l3-station-button':undefined} role={handler?'button':undefined}
            tabIndex={handler?0:undefined} style={handler?{pointerEvents:'all'}:undefined}
            aria-label={handler?s+' Track '+t+', '+(selected?'Remove Track Blockage':'Block Track'):undefined}
            aria-pressed={handler?selected:undefined}
            aria-description={handler&&block?'Out of Service: '+affected.map(track=>'Track '+track).join(' and ')+'.':undefined}
            onClick={handler?activate:undefined}
            onKeyDown={handler?event=>{
              if(event.key===' '||event.key==='Enter'){
                event.preventDefault();if(!event.repeat)activate();
              }
            }:undefined}>
            <rect x={bx-stationWidth/2} y={by-badgeHeight/2} width={stationWidth} height={badgeHeight} rx="6" fill={block?c.failBg:c.badge} stroke={block?'none':c.edge}/>
            {block&&<rect className={studio?'l3-alert-pulse l3-platform-pulse':undefined} x={bx-stationWidth/2} y={by-badgeHeight/2} width={stationWidth} height={badgeHeight} rx="6" fill="none" stroke={c.fail} strokeWidth="1" opacity={.32+.68*pulseStrength}/>}
            {onStationClick&&<rect className="l3-station-hover" x={bx-stationWidth/2} y={by-badgeHeight/2} width={stationWidth} height={badgeHeight} rx="6" fill={c.failBg} stroke={c.fail} strokeWidth="1" opacity="0"/>}
            <text {...label} x={bx} y={by+(central?-1.5:4.5)} fontSize={central?11:compactLabel?11.5:12.5} fontWeight="700">{s}</text>
            {central&&<text {...label} x={bx} y={by+9} fontSize="8.5" fontWeight="600" fill={c.subtle}>{'PF'+t}</text>}
            {block&&<title>{s+' · Out of Service: '+affected.map(track=>'Track '+track).join(' and ')}</title>}
          </g>;
        })}
        {[2,1].map(t=>{
          const px=platformX(s,t),py=railY(t),block=scene.outages.has(s+'-'+t);
          const active=scene.routes.find(r=>r.service.spans?.some(span=>span.track===t&&span.start<=stationX(s,t)&&stationX(s,t)<=span.end));
          return <g key={t} data-platform={s+'-'+t} data-out-of-service={block||undefined}>
          <circle className="l3-station-node" cx={px} cy={py} r="2.3" fill={c.paper} stroke={block?c.rail:active?c[active.color]:c.rail} strokeWidth="1.2"/>
          {block&&<title>{s+' Track '+t+' Out of Service'}</title>}
        </g>;
      })}</g>)}
      {(scene.strandedTrains||[]).map(marker=>{
        const trainId=typeof marker.trainId==='string'?marker.trainId.trim().slice(0,24):'';
        const trainName=trainId?'Train '+trainId:'Stranded Train';
        const description=(trainId?'Stranded '+trainName:trainName)+' · '+marker.from+'–'+marker.to+' · Track '+marker.track;
        const labelWidth=Math.max(32,trainId.length*6.1+14);
        const labelHeight=18;
        const labelX=Math.max(6,Math.min(scene.width-labelWidth-6,marker.x-labelWidth/2));
        let labelY=marker.y-38;
        // Keep the ID above its marker, clear of the central platform badges.
        for(let attempt=0;attempt<3;attempt++){
          const overlap=scene.stations.some(station=>stationBadges(station).some(b=>{
            if(!b.central)return false;
            const bx=x(b.x)+(b.offsetX||0);
            return labelX<bx+stationWidth/2+3&&labelX+labelWidth>bx-stationWidth/2-3&&labelY<b.y+16&&labelY+labelHeight>b.y-16;
          }));
          if(!overlap)break;
          labelY-=24;
        }
        const openMenu=event=>{
          event.preventDefault();event.stopPropagation();onStrandedTrainContextMenu?.(event,marker);
        };
        return <g key={marker.id} data-stranded-train={marker.id} className="l3-stranded-train"
          role={onStrandedTrainContextMenu?'group':'img'} aria-label={description}
          onPointerDown={strandedTrainInteraction?event=>strandedTrainInteraction.onPointerDown(event,marker):onStrandedTrainContextMenu?event=>event.stopPropagation():undefined}
          onPointerMove={strandedTrainInteraction?.onPointerMove}
          onPointerUp={strandedTrainInteraction?.onPointerUp}
          onPointerCancel={strandedTrainInteraction?.onPointerCancel}
          onLostPointerCapture={strandedTrainInteraction?.onLostPointerCapture}
          onContextMenu={onStrandedTrainContextMenu?openMenu:undefined}
          onKeyDown={onStrandedTrainContextMenu?event=>{
            strandedTrainInteraction?.onKeyDown(event,marker);
            if(['Enter',' ','ContextMenu'].includes(event.key)||(event.shiftKey&&event.key==='F10')){
              event.preventDefault();event.stopPropagation();if(!event.repeat)onStrandedTrainContextMenu(event,marker);
            }
          }:undefined}>
          <g className="l3-stranded-train-control" role={onStrandedTrainContextMenu?'button':undefined}
            tabIndex={onStrandedTrainContextMenu?0:undefined}
            aria-label={onStrandedTrainContextMenu?description+' · Open Train Menu':undefined}
            aria-description={strandedTrainInteraction?'Drag to an empty section on either track. Use Left and Right to adjust position, Up for Track 2 and Down for Track 1. Click the ID box to edit, or right-click the train for more actions.':undefined}
            aria-keyshortcuts={strandedTrainInteraction?'ArrowLeft ArrowRight ArrowUp ArrowDown':undefined}
            aria-haspopup={onStrandedTrainContextMenu?'dialog':undefined}>
          <title>{description+(strandedTrainInteraction?' · Drag to Adjust Position':'')}</title>
          {onStrandedTrainContextMenu&&<rect className="l3-stranded-train-hit" x={marker.x-18} y={marker.y-13} width="36" height="26" rx="6" fill="transparent"/>}
          <g className={studio?'l3-stranded-train-pulse':undefined} opacity={.68+.32*pulseStrength}>
            <Train pose={marker.pose} color={c.fail} variant={description}/>
          </g>
          </g>
          {trainId&&<StrandedTrainLabel marker={marker} trainId={trainId} x={labelX} y={labelY}
            width={labelWidth} height={labelHeight} canvasWidth={scene.width} colors={c} fontFamily={mono.fontFamily}
            onSave={onUpdateStrandedTrainId}/>}
        </g>;
      })}
    </g>
  </svg>;
}

function TrainMarker({code,x=0,y=0,color,ink}) {
  const width=markerWidth(code);
  return <g data-train-marker={code} transform={'translate('+x+' '+y+')'}>
    <rect x={-width/2} y={-MARKER_HEIGHT/2} width={width} height={MARKER_HEIGHT} rx="4" fill={color} stroke={ink} strokeWidth="1"/>
    <text x="0" y="3.6" fill={ink} textAnchor="middle" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="10">{code}</text>
  </g>;
}

export function Train({pose,color,variant,routeId,markerCode,markerInk}) {
  return <g transform={'translate('+pose.x+' '+pose.y+')'} display={pose.visible===false?'none':undefined} data-service-train={routeId} aria-label={variant} pointerEvents="none">
    <g data-car-body="" transform={'rotate('+pose.angle+')'}>
    <rect x="-12.5" y="-5.6" width="25" height="11.2" rx="4.4" fill={color} stroke="#fff" strokeWidth="1.4"/>
    <path d="M-9 -3.8H8" stroke="#fff" strokeOpacity=".62" strokeWidth="1" strokeLinecap="round"/>
    <path d="M-9 3.7H8" stroke="#102938" strokeOpacity=".32" strokeWidth="1" strokeLinecap="round"/>
    {[-7.8,-2.1,3.6].map(x=><rect key={x} x={x} y="-2.7" width="3.7" height="5.4" rx=".9" fill="#eff7ff"/>)}
    <circle cx="9.1" cy="0" r="1" fill="#fff5cc"/>
    </g>
    {markerCode&&<TrainMarker code={markerCode} y={MARKER_CENTER_Y} color={color} ink={markerInk}/>}
  </g>;
}

export function MovingTrains({scene,colors,phase,showTrainMarkers=false}) {
  return <svg className="l3-moving" viewBox={'0 0 '+scene.width+' '+HEIGHT} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    {scene.routes.filter(r=>r.path&&!r.service.glance).map(r=><Train key={r.service.id} pose={routePose(r,phase)} color={trainColor(r,colors)} routeId={r.service.id} markerCode={showTrainMarkers?r.markerCode:null} markerInk={colors.paper} variant={r.service.trainMovementNote?'DID '+r.service.mission+' Train Movement · '+r.service.label:r.service.label}/>)}
  </svg>;
}
