import React, {useState} from 'react';
import {Link2} from 'lucide-react';
import {ActionButton, Tip} from '../components/ProUI';
import {Dialog} from '../Dialog';

export function CopyViewLink({getLink, notify}) {
  const [manualLink, setManualLink] = useState(null);
  async function copy() {
    let link;
    try {
      link = getLink();
    } catch (error) {
      notify(error.message, 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      notify('View link copied');
    } catch {
      setManualLink(link);
    }
  }
  return <>
    <Tip label="Copy view link"><ActionButton type="button" variant="ghost" size="icon" className="l3-copy-view"
      aria-label="Copy view link" onClick={copy}><Link2 size={15} aria-hidden/></ActionButton></Tip>
    {manualLink && <Dialog title="Copy view link" close={()=>setManualLink(null)}>
      <div className="dialog-body"><label className="form-field">View link
        <input readOnly autoFocus value={manualLink} onFocus={event=>event.target.select()}/>
      </label></div>
    </Dialog>}
  </>;
}
