// Pointer capture retargets mouse clicks to the scroller. Check the actual
// position so a double-click on a track, train or station cannot reset zoom.
export function isDiagramSpace(scroller,art,{clientX,clientY}){
  const doc=scroller.ownerDocument;
  art.setAttribute('data-check-space','');
  try{
    const hit=doc.elementFromPoint(clientX,clientY);
    if(hit===scroller){
      // Exclude native scrollbars, including on scaled laptop layouts.
      const rect=scroller.getBoundingClientRect();
      return clientX-rect.left<scroller.clientWidth*rect.width/scroller.offsetWidth &&
        clientY-rect.top<scroller.clientHeight*rect.height/scroller.offsetHeight;
    }
    return hit===art||(hit!==null&&hit===art.querySelector('.l3-svg'));
  }finally{
    art.removeAttribute('data-check-space');
  }
}

const distance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);

// Use native double-click timing for a mouse. For touch, require two short,
// stationary taps in the same spot. A pan or multi-touch gesture breaks a pair.
export function diagramReset(isSpace,onReset){
  let firstTap=null,press=null,mouseClicks=0;
  function cancel(){
    press=null;firstTap=null;mouseClicks=0;
  }
  function down(event){
    if(event.button!==0||!event.isPrimary||!isSpace(event)){cancel();return;}
    if(event.pointerType==='mouse')firstTap=null;
    else mouseClicks=0;
    press=event;
  }
  function move(event){
    if(press&&distance(press,event)>10)cancel();
  }
  function up(event){
    const start=press;
    press=null;
    if(!start||event.pointerId!==start.pointerId||distance(start,event)>10||!isSpace(event)){cancel();return;}
    if(event.pointerType==='mouse'){mouseClicks++;return;}
    if(event.timeStamp-start.timeStamp>350){cancel();return;}
    if(firstTap&&start.timeStamp-firstTap.timeStamp<=350&&distance(firstTap,event)<=24){
      cancel();
      onReset();
    }else firstTap=event;
    return true;
  }
  function doubleClick(event){
    if(event.button!==0||mouseClicks<2||!isSpace(event))return;
    event.preventDefault();
    cancel();
    onReset();
  }
  return {down,move,up,doubleClick,cancel};
}
