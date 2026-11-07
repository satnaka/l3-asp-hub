// Work in unzoomed CSS pixels. clientWidth/clientHeight round fractional sizes
// up on some display scales, putting fitted SVGs just over the scrollbar edge.
// Reserve the native scrollbar gutter on both axes, even before overflow.
export function canvasViewport(width,height,gutter=0) {
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return null;
  const reserve=Math.max(0,gutter)+1;
  return {width:Math.max(1,Math.floor(width-reserve)),height:Math.max(1,Math.floor(height-reserve))};
}
