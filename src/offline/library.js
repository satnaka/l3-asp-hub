import {normalizeSavedScenarios} from '../domain/scenarioLibrary.js';

// Only persist the public scenario fields after the last page has arrived.
// Do not let a broken record silently turn into a plan with fewer movements.
export function completeLibrary(raw, normalize) {
  if (!Array.isArray(raw)) throw new Error('Invalid scenario library.');
  const items = normalizeSavedScenarios(raw,normalize);
  const fields = ['failedPoints','ra','tp','blockedTracks','movements','alternativeTriggers','strandedTrains'];
  if (items.length !== raw.length || items.some((item,i) => {
    const input = raw[i].scenario;
    // Imported scenarios may explicitly have an unknown last edit date.
    return !input || !item.revision || raw[i].updatedAt !== item.updatedAt ||
      (!!raw[i].publishedAt !== !!item.publishedAt) || fields.some(field => {
        const values = input[field];
        if (values === undefined && ['alternativeTriggers','strandedTrains'].includes(field)) return false;
        return !Array.isArray(values) || values.length !== (item.scenario[field]?.length ?? 0);
      });
  })) throw new Error('Incomplete scenario library. Retry the sync.');
  return items;
}

function snapshotTransaction(value) {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('line3-offline',1);
    request.onupgradeneeded = () => request.result.createObjectStore('library');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Storage busy'));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('library',value ? 'readwrite':'readonly');
      const store = tx.objectStore('library');
      const get = store.get('snapshot');
      get.onsuccess = () => {
        // A second tab may already have completed a newer refresh.
        if (value && !(get.result?.started > value.started)) store.put(value,'snapshot');
      };
      tx.oncomplete = () => resolve(value ? !(get.result?.started > value.started) : get.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

export async function offlineLibrary(normalize) {
  const snapshot = await snapshotTransaction();
  if (!snapshot || !Number.isSafeInteger(snapshot.synced) || snapshot.synced <= 0) return null;
  return {synced:snapshot.synced,items:completeLibrary(snapshot.items,normalize)};
}
export function storeLibrary(items,started,synced) {
  return snapshotTransaction({items,started,synced});
}
