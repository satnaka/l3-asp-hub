import {Popover,PopoverButton,PopoverPanel} from '@headlessui/react';
import {CloudCheck,CloudOff,RefreshCw,MonitorCheck,CloudAlert} from 'lucide-react';
import {formatScenarioTime} from '../domain/scenarioLibrary';
import './offline-status.css';

export function OfflineStatus({library}) {
  const {offline,syncing,synced,stored,shell,items,refresh} = library;
  const ready = stored && shell === 'ready';
  const updating = syncing || shell === 'checking';
  const status = offline ? 'Offline' : updating ? 'Syncing' : 'Online';
  const Icon = offline ? CloudOff : updating ? RefreshCw : ready ? CloudCheck : CloudAlert;
  const stamp = synced ? formatScenarioTime(synced) : '';
  const published = items.filter(item=>item.publishedAt).length;
  const hint = offline ? synced ? 'Last synced '+stamp : syncing ? 'Checking local data' : 'No local library' :
    updating ? '' : ready ? 'Offline Ready' : shell === 'updated' ? 'Refresh to update' : 'Offline unavailable';
  return <Popover className="asp-connect">
    <PopoverButton className="asp-connect-button" data-state={status}
        aria-label={[status,hint].filter(Boolean).join(' · ')} title={hint || status}>
      <Icon size={15} aria-hidden/><span>{status}</span>{hint && <small>{hint}</small>}
    </PopoverButton>
    <PopoverPanel anchor={{to:'bottom start',gap:12,padding:10}} portal className="asp-connect-panel">
      <strong><MonitorCheck size={16} aria-hidden/>{ready ? 'Offline Ready' : shell === 'updated' ? 'Update available' : updating ? 'Checking offline access…' : 'Offline copy incomplete'}</strong>
      <p role="status">{synced ? 'Last synced '+stamp : 'No completed sync on this device.'}</p>
      {synced && <div className="asp-connect-counts"><span>ASP Library <b>{published}</b></span><span>Unpublished <b>{items.length-published}</b></span></div>}
      {offline && <p>{synced ? 'Using local data. Plans may have changed.' : 'ASP suggestions need a completed sync.'} You can preview and export GIFs. Reconnect to sign in or save changes.</p>}
      {!offline && ready && <p>Open this address in the same browser to use the simulator without internet.</p>}
      {shell === 'updated' ? <p>Refresh the page to load the latest version.</p> :
        !ready && !updating && <p>Connect and reload with site storage enabled to prepare this browser.</p>}
      <button type="button" disabled={syncing} onClick={()=>refresh()}><RefreshCw size={13} aria-hidden/>{syncing?'Syncing…':offline?'Retry connection':'Sync now'}</button>
    </PopoverPanel>
  </Popover>;
}
