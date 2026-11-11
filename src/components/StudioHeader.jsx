import { ChevronLeft, Monitor, Moon, Sun, TrainFront, LogIn, UserRound } from 'lucide-react';
import { PresenceTiles } from './AccountAccess';
import { ActionButton, CommandLauncher, Tip } from './ProUI';

function Tool({label, icon: Icon, onClick, active}) {
  return <Tip label={label} side="bottom"><ActionButton variant="ghost" size="icon" className="bar-tool" aria-label={label} aria-pressed={active} onClick={onClick}><Icon size={15} aria-hidden/></ActionButton></Tip>;
}

export function StudioHeader({atStudio, actions, appearance, setAppearance, onHome, user, onlineUsers=[], authLoading=false, onAccount}) {
  return <header className="workspace-bar">
    <div className="workspace-ident"><button className="workspace-mark" onClick={onHome} aria-label="Riyadh Metro Line 3 Alternative Service Plan home"><span aria-hidden><TrainFront size={16}/></span><strong>Riyadh Metro Line 3 Alternative Service Plan</strong></button></div>
    <div className="workspace-tools">
      <PresenceTiles onlineUsers={onlineUsers} currentUser={user} compact/>
      <CommandLauncher className="bar-search" actions={actions}/>
      <ActionButton variant="ghost" size={user?'sm':'icon'} className={`workspace-account${user?'':' bar-tool'}`} onClick={onAccount} disabled={authLoading} aria-label={user?'Account and Editors':'Sign In'}>{user?<><UserRound size={15} aria-hidden/><span>{user.displayName}</span></>:<LogIn size={15} aria-hidden/>}</ActionButton>
      <div className="appearance-tools" role="group" aria-label="Color theme">{[['light',Sun],['dark',Moon],['system',Monitor]].map(([key,Icon])=><Tool key={key} icon={Icon} label={key[0].toUpperCase()+key.slice(1)+' theme'} active={appearance===key} onClick={()=>setAppearance(key)}/>)}</div>
      {!atStudio && <ActionButton size="sm" className="bar-primary" aria-label="Back to Studio" onClick={onHome}><ChevronLeft size={14}/><span>Back to Studio</span></ActionButton>}
    </div>
  </header>;
}
