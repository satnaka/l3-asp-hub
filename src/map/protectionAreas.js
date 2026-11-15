// Active keys, temporary hover previews and GIF updates share these exact bounds.
export function protectionAreaBounds(area,x) {
  return {x:x(area.start),y:18,width:Math.max(1,x(area.end)-x(area.start)),height:250,rx:5};
}

// Only the dashed outline pulses. Cache small edge tiles, including rounded
// corners, rather than a full area image for every pulse level.
export function protectionAreaPulseRegions(scene,zoom,headerHeight) {
  const regions=[],maxWidth=Math.ceil(52*zoom),maxHeight=Math.ceil(36*zoom);
  for(const area of scene.areas){
    const {x,y,width,height,rx}=protectionAreaBounds(area,scene.x);
    const pad=2,inset=rx+pad,band=rx+2*pad;
    const edges=[
      [x-pad,y-pad,width+2*pad,band],
      [x-pad,y+height-inset,width+2*pad,band],
      [x-pad,y+inset,band,height-2*inset],
      [x+width-inset,y+inset,band,height-2*inset],
    ];
    for(const [left,top,w,h] of edges){
      const startX=Math.floor(left*zoom),startY=Math.floor((top+headerHeight)*zoom);
      const endX=Math.ceil((left+w)*zoom),endY=Math.ceil((top+h+headerHeight)*zoom);
      for(let ty=startY;ty<endY;ty+=maxHeight)for(let tx=startX;tx<endX;tx+=maxWidth){
        regions.push({x:tx,y:ty,w:Math.min(maxWidth,endX-tx),h:Math.min(maxHeight,endY-ty)});
      }
    }
  }
  return regions;
}
