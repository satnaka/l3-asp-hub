import {useEffect, useId, useRef, useState} from 'react';
import {Check} from 'lucide-react';
import {Dialog} from '../Dialog';
import {ActionButton, SearchInput} from '../components/ProUI';
import {AIThinkingLoader} from '../components/beui/premium/ai-thinking-loader';
import {triggerSummary} from '../domain/scenarioTriggers';
import {scenarioTan} from '../domain/sharedScenarios';

export function PublishedTanPanel({request, onCancel, onFinish}) {
  const {entry, action, challenge, receivedAt} = request;
  const codeId=useId();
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
  const addingTrigger = Boolean(request.triggerSave);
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
      } else {
        await scenarioTan(entry.id,{step:'verify',tan:challenge.tan,code:input});
        setVerified(true);setInput('');
      }
    } catch (failure) { completed.current=false;setError(failure.message); }
    finally {inFlight.current=false;setBusy(false);}
  }
  return <Dialog layerClassName="tan-layer" eyebrow={null} title={addingTrigger?'Add alternative trigger?':deleting?'Delete published ASP?':'Edit published ASP?'} close={onCancel} busy={busy}>
    <form className="dialog-body tan-form" onSubmit={submit}>
      <p className="tan-name">{entry.name}{addingTrigger&&' · '+triggerSummary(request.triggerSave.trigger)}</p>
      {expired ? <p role="status">TAN expired. Reopen this action for a new code.</p> : verified ? (
        <div className="tan-review">
          <span className="tan-verified" role="status"><Check size={15} aria-hidden/>Code verified</span>
          {remaining > 0 && <span className="tan-countdown">Ready in {remaining}s</span>}
        </div>
      ) : <>
        <div className="tan-challenge">
          <output id={codeId} className="tan-code" aria-live="off" aria-label="TAN code">{challenge.code}</output>
          <div className="tan-countdown">
            <AIThinkingLoader variant="orbit" label="Waiting for TAN entry" className="tan-orbit [&>span]:sr-only"/>
            <span role="timer" aria-label={'Code expires in '+remaining+' seconds'}>{remaining}s</span>
          </div>
        </div>
        <SearchInput aria-label="Enter the six-digit TAN" aria-describedby={codeId} placeholder="Enter the six-digit TAN" type="text" inputMode="numeric"
          autoComplete="off" maxLength={6} autoFocus value={input} disabled={busy}
          onChange={value=>{setInput(value.replace(/\D/g,''));setError('');}}/>
      </>}
      {error && !expired && <p className="tan-error" role="alert">{error}</p>}
      <div className="form-actions">
        <ActionButton type="button" variant="ghost" disabled={busy} onClick={onCancel}>{expired?'Close':'Cancel'}</ActionButton>
        {!expired && <ActionButton type="submit" variant={verified&&deleting?'outline':'primary'} className={verified&&deleting?'scenario-delete-confirm':undefined}
          disabled={busy || (verified ? remaining > 0 : input.length !== 6)}>{verified?(addingTrigger?'Save trigger':deleting?'Delete ASP':'Start editing'):'Verify code'}</ActionButton>}
      </div>
    </form>
  </Dialog>;
}
