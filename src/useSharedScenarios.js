import {useCallback, useEffect, useRef, useState} from 'react';
import {listSharedScenarios} from './domain/sharedScenarios';
import {normalizeSavedScenarios} from './domain/scenarioLibrary';

export function useSharedScenarios(normalizeScenario) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const serial = useRef(0);
  const refresh = useCallback(async (background = false) => {
    const current = ++serial.current;
    if (!background) setLoading(true);
    try {
      const records = normalizeSavedScenarios(await listSharedScenarios(), normalizeScenario);
      if (current === serial.current) { setItems(records); setError(''); setLoading(false); }
      return records;
    } catch (failure) {
      if (current === serial.current) { setError(failure.message); setLoading(false); }
      return null;
    }
  }, [normalizeScenario]);
  useEffect(() => {
    refresh();
    const update = () => { if (document.visibilityState === 'visible') refresh(true); };
    const timer = setInterval(update, 15000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => { ++serial.current; clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, [refresh]);
  const accept = useCallback(entry => {
    ++serial.current;
    const [record] = normalizeSavedScenarios([entry], normalizeScenario);
    if (record) setItems(previous => [record, ...previous.filter(item => item.id !== record.id)]);
    setError(''); setLoading(false);
    return record;
  }, [normalizeScenario]);
  const remove = useCallback(id => { ++serial.current; setItems(previous => previous.filter(item => item.id !== id)); }, []);
  return {items, loading, error, refresh, accept, remove};
}
