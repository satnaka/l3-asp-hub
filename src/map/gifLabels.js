import {getEditableTrackBlocks} from '../domain/simulatorEngine.js';

export function gifTitle(name) {
  const title=String(name??'').trim();
  if(/^(?:MOVEMENT PREVIEW|NEW SCENARIO)$/i.test(title))return 'CUSTOM ASP';
  const asp=title.match(/^(?:MODIFIED\s+)?ASP[ -]*(\d+[A-Z]?)\b/i);
  if(asp){
    const modified=/^MODIFIED\s|\bWITH MODIFICATION\b/i.test(title);
    return (modified?'MODIFIED ':'')+'ASP'+asp[1].toUpperCase();
  }
  return title.replace(/\b(?:DID|Mission ID)\s*[-#:]?\s*\d+\b/gi,'')
    .replace(/[ ·|–—/-]+$/,'').trim().toUpperCase()||'LINE 3';
}

// Pair matching shuttles for the key only. The tracks still have separate
// animations, timing and (optionally) marker letters.
export function gifMovements(routes,showTrainMarkers=false) {
  const turnbacks=[],shuttles=[];
  for(const route of routes){
    const {service:s}=route;
    if(s.glance)continue;
    if(s.kind!=='shuttle'){
      turnbacks.push([route]);
      continue;
    }
    const pair=shuttles.find(group=>{
      const first=group[0].service;
      return group.length===1 && first.fromTrack!==s.fromTrack &&
        ((first.from===s.from&&first.to===s.to)||(first.from===s.to&&first.to===s.from));
    });
    if(pair)pair.push(route);
    else shuttles.push([route]);
  }
  function describe(groups,type){
    return groups.map((group,i)=>{
      const {service:s,color}=group[0];
      const label=groups.length>1?type+' '+(i+1):type;
      const tracks=s.kind==='shuttle'&&group.length===1?'Track '+s.fromTrack:'both tracks';
      const endpoints=s.from+' ↔ '+s.to;
      return {label,endpoints,tracks,color,
        markers:showTrainMarkers?group.map(r=>r.markerCode).filter(Boolean):[]};
    });
  }
  return [...describe(turnbacks,'Turnback'),...describe(shuttles,'Shuttle')];
}

export function gifDetails(title,scenario,strandedTrains) {
  // An ASP already has its incident marked directly on the drawing.
  if(/^ASP\d+[A-Z]?$/.test(title))return [];
  const labels=[];
  const platforms=new Map();
  for(const {station,track} of getEditableTrackBlocks(scenario)){
    if(!platforms.has(station))platforms.set(station,new Set());
    platforms.get(station).add(track);
  }
  for(const [station,tracks] of platforms){
    labels.push(station+' '+[...tracks].sort().map(track=>'PF'+track).join(' & ')+' - Out Of Service');
  }
  for(const train of strandedTrains){
    const id=train.trainId?.trim().slice(0,24);
    labels.push('Stranded Train'+(id?' '+id:'')+' '+train.from+'–'+train.to+' T'+train.track);
  }
  return labels;
}

// Keep route names, endpoints and track labels on one baseline. Measure before
// drawing so narrow diagrams can stack the key without shrinking the map.
export function gifHeader(ctx,{title,details,movements,width,colors}) {
  const size=Math.max(16,Math.min(34,Math.round(width/51)));
  const pad=Math.round(size),inner=width-2*pad,line=Math.ceil(size*1.58);
  const font=(weight,scale=1)=>weight+' '+Math.round(scale*size)+'px "Geist Variable", Arial, sans-serif';
  const measure=(value,face)=>{ctx.font=face;return ctx.measureText(value).width;};
  const modified=/^MODIFIED ASP\d/.test(title);
  const name=title.replace(/^(?:MODIFIED )?ASP(\d)/,'ASP $1');
  const heading=font(700,1.55),kicker=font(650,.71),label=font(550,.86);
  const endpoints=font(700),track=font(500,.83);
  const titleWidth=Math.max(measure(name,heading),modified?measure('MODIFIED',kicker):0);
  const items=movements.map(item=>({...item,track:item.tracks==='both tracks'?'Both tracks':item.tracks}));
  const widest=field=>Math.max(0,...items.map(field));
  const lead=size*(Math.max(1,widest(item=>item.markers.length))*1.14+.33);
  const routeX=lead+widest(item=>measure(item.label,label))+size*.52;
  const trackX=routeX+widest(item=>measure(item.endpoints,endpoints))+size*.52;
  const keyWidth=trackX+widest(item=>measure(item.track,track));
  const gap=size*1.25;
  const inline=items.length>0 && titleWidth+2*gap+keyWidth<=inner;
  const start=inline?pad+titleWidth+2*gap:pad;
  const room=width-start-pad;
  const columns=items.length>1 && room>=keyWidth*2+gap?2:1;
  const columnWidth=(room-gap*(columns-1))/columns;
  const rows=Math.ceil(items.length/columns);
  const titleHeight=Math.ceil(size*(modified?2.62:1.9));
  const labelHeight=inline?Math.max(titleHeight,rows*line):titleHeight+rows*line;
  const top=Math.round(size*.59);
  const notes=[];
  for(const text of details){
    const joined=notes.length?notes.at(-1)+'   ·   '+text:text;
    if(notes.length&&measure(joined,track)<=inner)notes[notes.length-1]=joined;
    else notes.push(text);
  }
  const height=top*2+labelHeight+notes.length*line;
  function draw(ctx){
    ctx.save();
    ctx.textBaseline='middle';
    const center=top+(inline?labelHeight:titleHeight)/2;
    if(modified){
      ctx.font=kicker;ctx.fillStyle=colors.protected;
      ctx.fillText('MODIFIED',pad,center-size*.79);
    }
    ctx.font=heading;ctx.fillStyle=colors.ink;
    ctx.fillText(name,pad,center+(modified?size*.43:0),inner);
    if(inline){
      ctx.fillStyle=colors.edge;
      ctx.fillRect(start-gap,top,1.5,labelHeight);
    }
    const y=top+(inline?(labelHeight-rows*line)/2:titleHeight);
    for(const [index,item] of items.entries()){
      ctx.save();
      ctx.translate(start+Math.floor(index/rows)*(columnWidth+gap),y+line*(index%rows+.5));
      if(keyWidth>columnWidth)ctx.scale(columnWidth/keyWidth,1);
      ctx.fillStyle=colors[item.color];
      if(item.markers.length){
        for(const [i,marker] of item.markers.entries()){
          const cx=size*(.5+i*1.14);
          ctx.fillStyle=colors[item.color];ctx.beginPath();ctx.roundRect(cx-size/2,-size/2,size,size,size*.24);ctx.fill();
          ctx.fillStyle=colors.paper;ctx.font=font(700,.72);ctx.textAlign='center';
          ctx.fillText(marker,cx,0,size*.92);
        }
        ctx.textAlign='left';
      }else{
        ctx.beginPath();ctx.roundRect(0,-size*.13,size*.94,size*.26,size*.13);ctx.fill();
      }
      ctx.font=label;ctx.fillStyle=colors.ink;ctx.fillText(item.label,lead,0);
      ctx.font=endpoints;ctx.fillText(item.endpoints,routeX,0);
      ctx.font=track;ctx.fillStyle=colors.subtle;ctx.fillText(item.track,trackX,0);
      ctx.restore();
    }
    ctx.font=track;ctx.fillStyle=colors.subtle;
    notes.forEach((text,i)=>ctx.fillText(text,pad,top+labelHeight+line*(i+.5),inner));
    ctx.fillStyle=colors.edge;ctx.fillRect(pad,height-1,inner,1);
    ctx.restore();
  }
  return {height,draw};
}
