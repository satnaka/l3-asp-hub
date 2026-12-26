export const displayStorageKey=viewerId=>
  'l3.diagram.display.v1.'+(viewerId==null?'guest':'user.'+viewerId);

export function displayPreferences(viewerId,stored){
  const visible=viewerId!=null;
  if(stored){
    try {
      const settings=JSON.parse(stored);
      if(typeof settings?.timer==='boolean'&&typeof settings?.controls==='boolean'){
        return {timer:settings.timer,controls:settings.controls,metrics:settings.metrics===true};
      }
    } catch { /* Ignore an invalid or outdated preference. */ }
  }
  return {timer:visible,controls:visible,metrics:false};
}
