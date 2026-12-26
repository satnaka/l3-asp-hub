import {useCallback, useEffect, useRef, useState} from 'react';

export const secureDashboard = 'https://l3-asp-hub.pages.dev/#simulator';
const sameOriginAuth = import.meta.env.DEV || ['127.0.0.1','localhost'].includes(location.hostname) || location.hostname.endsWith('.pages.dev');

async function authRequest(path, options = {}) {
  const response = await fetch('/api/auth/' + path, {
    ...options, credentials:'same-origin', cache:'no-store',
    headers:{'Content-Type':'application/json', ...options.headers},
    signal:AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || 'Account service is unavailable. Please try again.');
    error.status = response.status;
    throw error;
  }
  return body;
}

// Authentication stays in a server-owned HttpOnly cookie. Browser storage holds no credentials.
export function useAuth(offline) {
  const [user, setUser] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [loading, setLoading] = useState(sameOriginAuth);
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState('');
  const userRef = useRef(null), generation = useRef(0), channel = useRef(null);
  const accept = useCallback(body => {
    userRef.current = body.user || null;
    setUser(body.user || null);
    setOnlineUsers(body.onlineUsers || []);
    if (body.user?.role !== 'admin') setUsers([]);
    return body.user;
  }, []);
  const refresh = useCallback(async () => {
    if (!sameOriginAuth) return;
    const current = generation.current;
    try {
      const body = await authRequest('session');
      if (current === generation.current) accept(body);
    } catch (error) {
      if (current === generation.current && error.status === 401) { generation.current++; accept({}); }
    } finally { setLoading(false); }
  }, [accept]);
  useEffect(() => {
    if (offline) {
      generation.current++;
      accept({});setLoading(false);
      return;
    }
    refresh();
    const expire = () => { generation.current++; accept({}); };
    const heartbeat = async () => {
      if (document.visibilityState !== 'visible' || !sameOriginAuth) return;
      if (!userRef.current) { await refresh(); return; }
      const current = generation.current;
      try {
        const body = await authRequest('presence', {method:'POST', body:'{}'});
        if (current === generation.current) accept(body);
      } catch (error) {
        if (current === generation.current && error.status === 401) { generation.current++; accept({}); }
      }
    };
    const visible = () => { if (document.visibilityState === 'visible') heartbeat(); };
    const timer = setInterval(heartbeat, 15000);
    window.addEventListener('asp-session-expired', expire);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('asp-account');
      channel.current.onmessage = () => { generation.current++; refresh(); };
    }
    return () => {
      clearInterval(timer); channel.current?.close(); channel.current = null;
      window.removeEventListener('asp-session-expired', expire);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [accept, refresh, offline]);
  const login = async (username, password) => {
    generation.current++;
    const body = await authRequest('login', {method:'POST', body:JSON.stringify({username,password})});
    generation.current++;
    accept(body); channel.current?.postMessage('changed');
    return body.user;
  };
  const logout = async () => {
    generation.current++;
    await authRequest('logout', {method:'POST',body:'{}'});
    generation.current++; accept({}); channel.current?.postMessage('changed');
  };
  const refreshUsers = useCallback(async () => {
    if (userRef.current?.role !== 'admin') return;
    setUsersLoading(true); setUsersError('');
    const current=generation.current;
    try { const body = await authRequest('users'); if(current===generation.current)setUsers(body.users || []); }
    catch (error) { if(current===generation.current){setUsersError(error.message);if(error.status===401)accept({});} }
    finally { setUsersLoading(false); }
  }, [accept]);
  const changeUser = async (method, id, data) => {
    const current=generation.current;
    try { await authRequest('users' + (id ? '/' + encodeURIComponent(id) : ''), {method, ...(data ? {body:JSON.stringify(data)} : {})}); }
    catch(error){if(error.status===401&&current===generation.current)accept({});throw error;}
    await refreshUsers(); await refresh(); channel.current?.postMessage('changed');
  };
  return {user:offline?null:user, userRef, onlineUsers:offline?[]:onlineUsers, loading, canSignIn:sameOriginAuth, login, logout, refresh,
    users, usersLoading, usersError, refreshUsers,
    createUser:data => changeUser('POST',null,data),
    updateUser:(id,data) => changeUser('PATCH',id,data),
    deleteUser:id => changeUser('DELETE',id),
  };
}
