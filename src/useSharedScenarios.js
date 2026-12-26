import {useCallback, useEffect, useRef, useState} from 'react';
import {getSharedScenario,listSharedScenarios} from './domain/sharedScenarios';
import {normalizeSavedScenarios} from './domain/scenarioLibrary';
import {completeLibrary,offlineLibrary,storeLibrary} from './offline/library';
import {useOfflineShell} from './offline/useOfflineShell';

export function useSharedScenarios(normalizeScenario) {
  const shell = useOfflineShell();
  const [items,setItems] = useState([]);
  const [loading,setLoading] = useState(true);
  const [syncing,setSyncing] = useState(true);
  const [error,setError] = useState('');
  const [offline,setOffline] = useState(!navigator.onLine);
  const [synced,setSynced] = useState(null);
  const [stored,setStored] = useState(false);
  const serial = useRef(0), last = useRef(null), pending = useRef(false);

  const fallback = useCallback(async current => {
    setOffline(true);
    const copy = await offlineLibrary(normalizeScenario).catch(() => null);
    if (current !== serial.current) return;
    if (copy && (!last.current || copy.synced > last.current.synced)) {
      last.current = copy;
      setItems(copy.items); setSynced(copy.synced);
    }
    setStored(!!copy && copy.synced === last.current?.synced);
    setError(last.current ? '' : 'No offline copy yet. Reconnect to load the scenario library.');
    setLoading(false);setSyncing(false);
  },[normalizeScenario]);

  const refresh = useCallback(async (background = false) => {
    if (background && pending.current) return;
    const current = ++serial.current, started = Date.now();
    pending.current = true;
    if (!background) setSyncing(true);
    try {
      const records = completeLibrary(await listSharedScenarios(),normalizeScenario);
      if (current !== serial.current) return;
      const time = Date.now();
      last.current = {items:records,synced:time};
      setItems(records);setSynced(time);setError('');setLoading(false);setOffline(false);
      const persisted = await storeLibrary(records,started,time).catch(()=>false);
      if (current === serial.current) {setStored(persisted);setSyncing(false);}
      return records;
    } catch {
      if (current === serial.current) await fallback(current);
      return null;
    } finally {if (current === serial.current) pending.current = false;}
  },[normalizeScenario,fallback]);

  useEffect(() => {
    const update = () => { if (document.visibilityState === 'visible') refresh(true); };
    const disconnect = () => {pending.current=false;fallback(++serial.current);};
    const reconnect = () => refresh();
    if (navigator.onLine) refresh();
    else disconnect();
    const timer = setInterval(update,15000);
    window.addEventListener('offline',disconnect);
    window.addEventListener('online',reconnect);
    window.addEventListener('focus',update);
    document.addEventListener('visibilitychange',update);
    return () => {
      ++serial.current;pending.current=false;clearInterval(timer);
      window.removeEventListener('offline',disconnect);
      window.removeEventListener('online',reconnect);
      window.removeEventListener('focus',update);
      document.removeEventListener('visibilitychange',update);
    };
  },[refresh,fallback]);

  // Acknowledged mutations update the screen immediately. Only a complete,
  // fresh list can replace the offline snapshot, never an individual record.
  const accept = useCallback((entry,mutated=true) => {
    const [record] = normalizeSavedScenarios([entry],normalizeScenario);
    if (record) setItems(previous => [record,...previous.filter(item => item.id !== record.id)]);
    if (mutated) refresh();
    return record;
  },[normalizeScenario,refresh]);
  const remove = useCallback(id => {
    setItems(previous => previous.filter(item => item.id !== id));
    refresh();
  },[refresh]);
  async function open(entry,editing) {
    if (!editing && offline) return entry;
    try { return accept(await getSharedScenario(entry.id),false); }
    catch (failure) {
      if (editing || failure.status < 500) throw failure;
      pending.current=false;
      await fallback(++serial.current);
      const saved = last.current?.items.find(item=>item.id===entry.id);
      if (!saved) throw failure;
      return saved;
    }
  }
  return {items,loading,error,refresh,accept,remove,open,offline,synced,syncing,shell,stored};
}
