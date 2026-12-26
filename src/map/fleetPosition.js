import {STATIONS} from '../domain/network.js';
import {displayStationX,railY} from './geometry.js';

const last=STATIONS.length-1;

// A fraction is relative to the displayed interval. Its length on screen
// can vary even between neighbouring stations. It is not a chainage.
export function fleetAxis(scene,track){
  return STATIONS.map(station=>scene.x(displayStationX(station,track)));
}

export function fleetX(axis,position){
  const i=Math.min(last-1,Math.floor(position));
  return axis[i]+(position-i)*(axis[i+1]-axis[i]);
}

export function fleetLocation(axes,x,y){
  const track=y<(railY(1)+railY(2))/2?2:1;
  const axis=axes[track];
  if(x<=axis[0])return {track,position:0};
  if(x>=axis[last])return {track,position:last};
  const right=axis.findIndex(stop=>stop>=x);
  const fraction=(x-axis[right-1])/(axis[right]-axis[right-1]);
  const snapped=fraction<.12?0:fraction>.88?1:fraction;
  return {track,position:Math.round((right-1+snapped)*100)/100};
}

export function fleetKeyMove({track,position},key,fine){
  if(key==='ArrowUp'||key==='ArrowDown')return {track:key==='ArrowUp'?2:1,position};
  if(key!=='ArrowLeft'&&key!=='ArrowRight')return null;
  const step=key==='ArrowRight'?1:-1;
  // From a fractional position go to the next whole platform in that direction.
  const target=fine?Math.round((position+step*.1)*100)/100:
    step<0?Math.ceil(position)-1:Math.floor(position)+1;
  return {track,position:Math.max(0,Math.min(last,target))};
}
