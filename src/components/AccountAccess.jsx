import React, {useEffect, useRef, useState} from 'react';
import {motion, useReducedMotion} from 'motion/react';
import {EASE_OUT} from './beui/lib/ease';
import {Checkbox} from './beui/motion/checkbox';
import {Check, Eye, EyeOff, KeyRound, LockKeyhole, LogIn, LogOut, Pencil, ShieldCheck, Trash2, UserPlus, X} from 'lucide-react';
import {ActionButton, StatefulButton, PanelDialog, PanelDialogTitle, PanelDialogDescription, SearchInput} from './ProUI';
import {LivePresenceTile} from './beui/premium/bento-showcase/live-cursors-tile';
import './account-access.css';

function AccessModal({open,onClose,title,description,children,wide=false,busy=false}) {
  return <PanelDialog open={open} onOpenChange={next=>{if(!next&&!busy)onClose();}} className="account-access-layer" backdropClassName="account-access-backdrop" panelClassName={'account-access-panel'+(wide?' is-wide':'')}>
    <header className="account-access-head"><div><PanelDialogTitle as="h2">{title}</PanelDialogTitle>{description&&<PanelDialogDescription>{description}</PanelDialogDescription>}</div><ActionButton variant="ghost" size="icon" aria-label="Close Account Panel" disabled={busy} onClick={onClose}><X size={17}/></ActionButton></header>
    {children}
  </PanelDialog>;
}

function PasswordField({label='Password',value,onChange,autoComplete='current-password',disabled,minLength}) {
  const [visible,setVisible]=useState(false);
  return <SearchInput label={label} name="password" type={visible?'text':'password'} value={value} onChange={onChange} autoComplete={autoComplete} disabled={disabled} required minLength={minLength} maxLength={128} leftIcon={<KeyRound/>} className="account-input" rightIcon={<ActionButton variant="plain" type="button" aria-label={visible?'Hide Password':'Show Password'} aria-pressed={visible} disabled={disabled} onClick={()=>setVisible(!visible)}>{visible?<EyeOff/>:<Eye/>}</ActionButton>}/>;
}

export function LoginPanel({open,onClose,onLogin}) {
  const reduceMotion=useReducedMotion();
  const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const submitting=useRef(false);
  useEffect(()=>{if(!open){setPassword('');setError('');}},[open]);
  async function submit(event){
    event.preventDefault();if(submitting.current)return;submitting.current=true;setBusy(true);setError('');
    try {await onLogin(username.trim(),password);setPassword('');}
    catch(failure){setError(failure?.message||'Unable to sign in. Please try again.');}
    finally{submitting.current=false;setBusy(false);}
  }
  return <AccessModal open={open} onClose={onClose} title="Sign In" description="Save, duplicate, and edit unpublished scenarios with your account." busy={busy}>
    <form className="account-access-body account-form" onSubmit={submit}>
      <div className="account-signin-symbol" aria-hidden><LockKeyhole size={23}/></div>
      <SearchInput label="Username" name="username" value={username} onChange={setUsername} autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={32} disabled={busy} autoFocus className="account-input"/>
      <PasswordField value={password} onChange={setPassword} disabled={busy}/>
      {error&&<motion.p initial={reduceMotion?false:{opacity:0}} animate={{opacity:1}} transition={{duration:reduceMotion?0:0.16,ease:EASE_OUT}} className="account-error" role="alert">{error}</motion.p>}
      <StatefulButton type="submit" state={busy?'loading':'idle'} loadingText="Signing In…" icon={<LogIn size={16}/>} disabled={busy||!username.trim()||!password} className="account-signin-submit">Sign In</StatefulButton>
      <p className="account-help">Viewing and exploring the simulator is open to everyone.</p>
    </form>
  </AccessModal>;
}

export function PresenceTiles({onlineUsers=[],currentUser,users,compact=false}) {
  return <LivePresenceTile people={compact?onlineUsers:(users?.length?users:onlineUsers)} onlineIds={onlineUsers.map(user=>user.id)} currentUserId={currentUser?.id} compact={compact} capacity={users?3:onlineUsers.length}/>;
}

export function AccountPanel({open,onClose,user,onlineUsers=[],users=[],loading=false,error,onRefresh,onCreate,onUpdate,onDelete,onLogout}) {
  const reduceMotion=useReducedMotion();
  const entrance={initial:reduceMotion?false:{opacity:0},animate:{opacity:1},transition:{duration:reduceMotion?0:0.16,ease:EASE_OUT}};
  const [mode,setMode]=useState(null),[username,setUsername]=useState(''),[displayName,setDisplayName]=useState(''),[password,setPassword]=useState(''),[enabled,setEnabled]=useState(true);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[localError,setLocalError]=useState('');
  const submitting=useRef(false);
  const admin=user?.role==='admin';
  useEffect(()=>{if(!open){setMode(null);setPassword('');setLocalError('');setMessage('');}},[open]);
  const records=admin?users:[user].filter(Boolean);
  function edit(next){setMode(next);setUsername('');setDisplayName(next?.user?.displayName||'');setEnabled(!next?.user?.disabled);setPassword('');setLocalError('');setMessage('');}
  async function run(action,success){
    if(submitting.current)return;submitting.current=true;setBusy(true);setLocalError('');setMessage('');
    try {await action();setMessage(success);setMode(null);setPassword('');}
    catch(failure){setLocalError(failure?.message||'The account could not be updated. Please try again.');}
    finally{submitting.current=false;setBusy(false);}
  }
  function submit(event){
    event.preventDefault();
    if(mode?.kind==='create')return run(()=>onCreate({username:username.trim(),displayName:displayName.trim(),password}),'Editor Account Created.');
    if(mode?.kind==='profile')return run(()=>onUpdate(mode.user.id,{displayName:displayName.trim(),disabled:!enabled}),'Account Updated.');
    if(mode?.kind==='password')return run(()=>onUpdate(mode.user.id,{password}),'Password Updated. Previous Sessions Have Been Signed Out.');
  }
  return <AccessModal open={open} onClose={onClose} title={admin?'Account & Editors':'Your Account'} description={user?`${user.displayName || user.username} · ${admin?'Administrator':'Editor'}`:undefined} busy={busy} wide>
    <div className="account-access-body">
      <section className="account-online"><div className="account-section-title"><h3>Online Now</h3><span>{onlineUsers.length} Online</span></div><PresenceTiles onlineUsers={onlineUsers} currentUser={user} users={admin?users:undefined}/></section>
      {admin&&<section className="account-editors"><div className="account-section-title"><h3>Accounts</h3><span>{users.length} / 3</span></div>
        <p className="account-help">One administrator and up to two editors.</p>
        {loading&&!users.length?<p className="account-help" role="status">Loading Accounts…</p>:<ul className="account-user-list">{records.map(record=><motion.li key={record.id} {...entrance}>
          <div className="account-user-details"><strong>{record.displayName || record.username}{record.role==='admin'&&<ShieldCheck size={13} aria-label="Administrator"/>}</strong><small>@{record.username} · {record.disabled?'Disabled':record.role==='admin'?'Administrator':'Editor'}</small></div>
          {record.role!=='admin'&&<div className="account-user-actions"><ActionButton variant="ghost" size="icon" disabled={busy} aria-label={`Edit ${record.username}`} onClick={()=>edit({kind:'profile',user:record})}><Pencil size={14}/></ActionButton><ActionButton variant="ghost" size="icon" disabled={busy} aria-label={`Reset Password for ${record.username}`} onClick={()=>edit({kind:'password',user:record})}><KeyRound size={14}/></ActionButton><ActionButton variant="ghost" size="icon" disabled={busy} aria-label={`Delete ${record.username}`} onClick={()=>edit({kind:'delete',user:record})}><Trash2 size={14}/></ActionButton></div>}
        </motion.li>)}</ul>}
        {!mode&&<ActionButton variant="outline" size="sm" className="account-add-editor" disabled={busy||loading||users.length>=3} onClick={()=>edit({kind:'create'})}><UserPlus size={14}/>Add Editor</ActionButton>}
        {mode&&mode.kind!=='delete'&&<motion.form key={mode.kind} {...entrance} className="account-inline-form account-form" onSubmit={submit}>
          <div className="account-section-title"><h3>{mode.kind==='create'?'New Editor':mode.kind==='profile'?'Edit Account':'Reset Password'}</h3><ActionButton variant="ghost" size="icon" disabled={busy} aria-label="Cancel Account Changes" onClick={()=>edit(null)}><X size={14}/></ActionButton></div>
          {mode.kind==='create'&&<SearchInput label="Username" name="new-username" value={username} onChange={setUsername} autoComplete="off" autoCapitalize="none" spellCheck={false} pattern={'[a-zA-Z0-9][a-zA-Z0-9_.\\-]{2,31}'} minLength={3} maxLength={32} required disabled={busy} className="account-input"/>}
          {mode.kind!=='password'&&<SearchInput label="Display Name" name="display-name" value={displayName} onChange={setDisplayName} autoComplete="off" maxLength={60} required disabled={busy} className="account-input"/>}
          {mode.kind!=='profile'&&<><PasswordField label={mode.kind==='create'?'Password':'New Password'} value={password} onChange={setPassword} autoComplete="new-password" minLength={12} disabled={busy}/><p className="account-help">Use at least 12 characters.</p></>}
          {mode.kind==='profile'&&<Checkbox className="account-disabled-toggle" label="Account Enabled" checked={enabled} disabled={busy} onCheckedChange={setEnabled}/>}
          <ActionButton type="submit" size="sm" disabled={busy}><Check size={14}/>{busy?'Saving…':mode.kind==='create'?'Create Editor':'Save Changes'}</ActionButton>
        </motion.form>}
        {mode?.kind==='delete'&&<div className="account-delete-confirm"><strong>Delete @{mode.user.username}?</strong><p>This removes the editor account and signs them out. Unpublished scenarios remain saved.</p><div><ActionButton size="sm" variant="ghost" disabled={busy} onClick={()=>edit(null)}>Cancel</ActionButton><ActionButton size="sm" className="account-delete-button" disabled={busy} onClick={()=>run(()=>onDelete(mode.user.id),'Editor Account Deleted.')}><Trash2 size={14}/>{busy?'Deleting…':'Delete Editor'}</ActionButton></div></div>}
      </section>}
      {(localError||error)&&<div className="account-error" role="alert"><p>{localError||error}</p>{error&&onRefresh&&<ActionButton variant="ghost" size="sm" disabled={busy||loading} onClick={()=>{setLocalError('');onRefresh();}}>Try Again</ActionButton>}</div>}
      {message&&<p className="account-success" role="status"><Check size={14}/>{message}</p>}
      <footer className="account-footer"><span><ShieldCheck size={14}/>{admin?'Administrator Access':'Unpublished Scenario Editing'}</span><ActionButton variant="outline" size="sm" disabled={busy} onClick={()=>run(onLogout,'Signed Out.')}><LogOut size={14}/>Sign Out</ActionButton></footer>
    </div>
  </AccessModal>;
}
