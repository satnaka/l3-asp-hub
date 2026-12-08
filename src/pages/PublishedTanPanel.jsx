import {useEffect, useRef, useState} from 'react';
import {Check, ShieldCheck} from 'lucide-react';
import {Dialog} from '../Dialog';
import {ActionButton, SearchInput, Tip} from '../components/ProUI';
import {scenarioTan} from '../domain/sharedScenarios';

export function PublishedTanPanel({request, onCancel, onFinish}) {
  const {entry, action, challenge, receivedAt} = request;
  const [now,setNow] = useState(()=>performance.now());
  const [input,setInput] = useState('');
  const [verified,setVerified] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const completed = useRef(false);
  const inFlight = useRef(false);
  const remaining = Math.max(0, Math.ceil((challenge.expiresAt - challenge.serverTime - (now-receivedAt))/1000));
  const expired = remaining === 0 && !verified || now-receivedAt >= challenge.finishBy-challenge.serverTime;
  const deleting = action === 'delete';
  useEffect(()=>{
    const timer = setInterval(()=>setNow(performance.now()),200);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>()=>{
    if (!completed.current) scenarioTan(entry.id,{tan:challenge.tan},'DELETE').catch(()=>{});
  },[entry.id,challenge.tan]);

  async function submit(event) {
    event.preventDefault();
    if (expired || inFlight.current || (verified ? remaining > 0 : input.length !== 6)) return;
    inFlight.current=true;setBusy(true);setError('');
    try {
      if (verified) {
        completed.current=true;
        await onFinish(request);
        onCancel();
      } else {
        await scenarioTan(entry.id,{step:'verify',tan:challenge.tan,code:input});
        setVerified(true);setInput('');
      }
    } catch (failure) { completed.current=false;setError(failure.message); }
    finally {inFlight.current=false;setBusy(false);}
  }
  return <Dialog layerClassName="tan-layer" eyebrow="ASP Library" title={deleting?'Delete published ASP?':'Edit published ASP?'} close={onCancel} busy={busy}>
    <form className="dialog-body tan-form" onSubmit={submit}>
      <strong className="tan-name">{entry.name}</strong>
      {expired ? <p role="status">Confirmation expired. Close this panel to request a new TAN.</p> : <>
        <div className="tan-status"><Tip label="This one-time code is tied to this ASP, action and sign-in session."><button type="button" className="tan-help">{verified?<Check size={15}/>:<ShieldCheck size={15}/>} {verified?'Code verified':'TAN code'}</button></Tip>
          <span aria-label={remaining+' seconds remaining'}>{remaining}s</span></div>
        {!verified ? <>
          <output className="tan-code" aria-label="TAN code">{challenge.code}</output>
          <SearchInput label="Enter the six-digit TAN" type="text" inputMode="numeric" autoComplete="off" value={input}
            maxLength={6} autoFocus onChange={value=>setInput(value.replace(/\D/g,''))}/>
          <p>Verify the code within 30 seconds. You can cancel during the countdown.</p>
        </> : <p role="status">{remaining ? 'You can confirm '+(deleting?'deletion':'editing')+' when the countdown ends.' :
          deleting ? 'Confirm to remove this published ASP from the library.' : 'Open the diagram to edit this published ASP.'}</p>}
      </>}
      {error && <p className="tan-error" role="alert">{error}</p>}
      <div className="form-actions">
        <ActionButton type="button" variant="outline" disabled={busy} onClick={onCancel}>{expired?'Close':'Cancel'}</ActionButton>
        {!expired && <ActionButton type="submit" variant={verified&&deleting?'outline':'primary'} className={verified&&deleting?'scenario-delete-confirm':undefined}
          disabled={busy || (verified ? remaining > 0 : input.length !== 6)}>{verified?(deleting?'Delete ASP':'Start editing'):'Verify code'}</ActionButton>}
      </div>
    </form>
  </Dialog>;
}
