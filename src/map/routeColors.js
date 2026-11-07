// Distinct DID loop swatches and one shared shuttle color in the diagram and GIF.
// Keep the search preview pink and failure red separate from the route palette.
const swatches = {
  dark: ['#00B7FF','#00F5C8','#B7F52A','#FF963B','#829FFF',
    '#FFE14A','#38F477','#48E9FF','#ED91FF','#FFBC86','#66CFFF'],
  light: ['#0066DF','#008477','#567A00','#AF4E00','#4849CF',
    '#856400','#007D36','#007A9E','#A522AD','#A6532A','#2464AA']
};

function hslHex(h,s,l) {
  const a=s*Math.min(l,1-l);
  const channel=n=>{
    const k=(n+h/30)%12;
    return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');
  };
  return '#'+channel(0)+channel(8)+channel(4);
}
const luminance=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255)
  .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  .reduce((total,v,i)=>total+v*[.2126,.7152,.0722][i],0);

function movementSwatches(count,theme) {
  const dark=theme==='dark',colors=[...swatches[dark?'dark':'light']];
  // Extend instead of cycling back to the first six colors for larger selections.
  for(let i=0;colors.length<count;i++) {
    const hue=40+(i*137.508)%270;
    let lightness=dark?.62:.38,color;
    do {
      color=hslHex(hue,1,lightness);
      const contrast=dark?(luminance(color)+.05)/.05:1.025/(luminance(color)+.05);
      if(contrast>=4.5)break;
      lightness+=dark?.01:-.01;
    } while(lightness>.1&&lightness<.9);
    if(!colors.some(c=>c.toLowerCase()===color))colors.push(color);
  }
  return colors.slice(0,count);
}

const movementIdentity=s=>s.mission?'did-'+s.mission:s.id;
export function assignMovementColors(services) {
  const identities=[...new Set(services.filter(s=>!s.glance&&s.kind!=='shuttle').map(movementIdentity))].sort();
  const slots=new Map(identities.map((id,i)=>[id,'movement'+i]));
  return services.map(s=>s.glance?'glance':s.kind==='shuttle'?'shuttle':slots.get(movementIdentity(s)));
}

export function withMovementColors(base,theme,routes) {
  const count=routes.filter(r=>!r.service.glance&&r.service.kind!=='shuttle').length;
  const colors=movementSwatches(count,theme);
  return {...base,...Object.fromEntries(colors.map((color,i)=>['movement'+i,color]))};
}
