const apiBase = import.meta.env.DEV || ['127.0.0.1','localhost'].includes(location.hostname) || location.hostname.endsWith('.pages.dev')
  ? '/api/scenarios' : 'https://l3-asp-hub.pages.dev/api/scenarios';

async function request(path = '', options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.method ? 15000 : 4500);
  try {
    const response = await fetch(apiBase + path, {
      ...options, signal: controller.signal, cache: 'no-store', credentials:'same-origin',
      headers: {'Content-Type': 'application/json', ...options.headers},
    });
    let body;
    try { body = await response.json(); }
    catch { throw new Error('The unpublished library is unavailable. Your draft is still on this device.'); }
    if (!response.ok) {
      const error = new Error(body.error || 'The unpublished library request failed.');
      error.status = response.status;
      error.code = body.code;
      if (response.status === 401) window.dispatchEvent(new Event('asp-session-expired'));
      throw error;
    }
    return body;
  } catch (error) {
    if (error.name === 'AbortError' || error instanceof TypeError) {
      throw new Error('Could not connect to the unpublished library. Your draft is still on this device.');
    }
    throw error;
  } finally { clearTimeout(timeout); }
}

export async function listSharedScenarios() {
  const items = [], cursors = new Set();
  let cursor = null;
  do {
    const page = await request('?scope=all' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    if (!Array.isArray(page?.items) || !(page.nextCursor === null ||
      (typeof page.nextCursor === 'string' && page.nextCursor && page.items.at(-1)?.id === page.nextCursor))) throw new Error('The unpublished library returned an invalid response.');
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor && cursors.has(cursor)) throw new Error('The unpublished library could not finish loading. Try again.');
    cursors.add(cursor);
  } while (cursor);
  return items;
}

export async function getSharedScenario(id) { return (await request('/' + encodeURIComponent(id))).entry; }
export async function createSharedScenario(record) { return (await request('', {method:'POST', body:JSON.stringify(record)})).entry; }
export async function duplicateSharedScenario(sourceId, id) { return (await request('/' + encodeURIComponent(sourceId) + '/duplicate', {method:'POST', body:JSON.stringify({id})})).entry; }
export async function updateSharedScenario(id, record) { return (await request('/' + encodeURIComponent(id), {method:'PUT', body:JSON.stringify(record)})).entry; }
async function writeSharedTrigger(id, method, data) {
  return (await request('/' + encodeURIComponent(id) + '/triggers', {method, body:JSON.stringify(data)})).entry;
}
export function addSharedScenarioTrigger(id, trigger, revision) {
  return writeSharedTrigger(id, 'POST', {trigger, revision});
}
export async function addPublishedScenarioTrigger(id, trigger, revision, tan) {
  await scenarioTan(id, {step:'edit', tan});
  return writeSharedTrigger(id, 'POST', {trigger, revision, tan});
}
export function updateSharedScenarioTrigger(id, original, trigger, revision) {
  return writeSharedTrigger(id, 'PUT', {original, trigger, revision});
}
export function removeSharedScenarioTrigger(id, original, revision) {
  return writeSharedTrigger(id, 'DELETE', {original, revision});
}
export function deleteSharedScenario(id, revision) { return request('/' + encodeURIComponent(id), {method:'DELETE', body:JSON.stringify({revision})}); }
export const sharedRevisionNumber = revision => typeof revision === 'string' && /^shared:\d+$/.test(revision) ? Number(revision.slice(7)) : null;

export async function approveSharedScenario(id, revision) {
  return (await request('/' + encodeURIComponent(id) + '/approve', {method:'POST', body:JSON.stringify({revision})})).entry;
}
export function draftSummary() { return request('?scope=draft-summary'); }
export function changeAllDrafts(action, summary) {
  return request('?bulk=' + encodeURIComponent(action), {method:'POST', body:JSON.stringify(summary)});
}
export function scenarioTan(id, data, method='POST') {
  return request('/' + encodeURIComponent(id) + '/tan', {method,body:JSON.stringify(data)});
}
export function deletePublishedScenario(id, revision, tan) {
  return request('/' + encodeURIComponent(id) + '/published', {method:'DELETE',body:JSON.stringify({revision,tan})});
}
export async function updatePublishedScenario(id, record, tan) {
  return (await request('/' + encodeURIComponent(id) + '/published', {method:'PUT',body:JSON.stringify({...record,tan})})).entry;
}
