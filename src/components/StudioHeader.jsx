import { OfflineStatus } from './OfflineStatus';
import { Monitor, Moon, Sun, LogIn, UserRound } from 'lucide-react';
import { PresenceTiles } from './AccountAccess';
import { ActionButton, CommandLauncher, Tip } from './ProUI';
import { ScenarioTourMenu } from './ScenarioTour';

function Tool({label, icon: Icon, onClick, active}) {
  return <Tip label={label} side="bottom"><ActionButton variant="ghost" size="icon" className="bar-tool" aria-label={label} aria-pressed={active} onClick={onClick}><Icon size={15} aria-hidden/></ActionButton></Tip>;
}

export function StudioHeader({library,actions, onCommandHighlight, previewingLocation, appearance, setAppearance, user, onlineUsers=[], authLoading=false, onAccount, onStartTour}) {
  return <header className="workspace-bar">
    <OfflineStatus library={library}/>
    <div className="workspace-tools">
      {user&&onStartTour&&<ScenarioTourMenu onStart={onStartTour}/>}
      <CommandLauncher className="bar-search" actions={actions} onHighlightChange={onCommandHighlight} previewingLocation={previewingLocation}/>
      <ActionButton variant="ghost" size={user?'sm':'icon'} className={`workspace-account${user?'':' bar-tool'}`} onClick={onAccount} disabled={authLoading || library.offline} aria-label={user?'Account and Editors':'Sign In'}>{user?<><UserRound size={15} aria-hidden/><span>{user.displayName}</span></>:<LogIn size={15} aria-hidden/>}</ActionButton>
      <PresenceTiles onlineUsers={onlineUsers} currentUser={user} compact/>
      <div className="appearance-tools" role="group" aria-label="Color theme">{[['light',Sun],['dark',Moon],['system',Monitor]].map(([key,Icon])=><Tool key={key} icon={Icon} label={key[0].toUpperCase()+key.slice(1)+' theme'} active={appearance===key} onClick={()=>setAppearance(key)}/>)}</div>
    </div>
  </header>;
}
