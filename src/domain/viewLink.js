import {validateScenario} from '../../server/scenario-validation.js';
import {conditionKey, normalizeTriggerGroup} from './scenarioTriggers.js';
import {snapshotDiagramMovements} from './movementEditing.js';
import {createScenarioHistory} from './scenarioHistory.js';

const prefix = '#simulator/view/';
const maxTokenLength = 128 * 1024;
const fields = ['failedPoints', 'ra', 'tp', 'blockedTracks', 'movements', 'strandedTrains'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const only = (value, keys) => record(value) && Object.keys(value).every(key => keys.includes(key));
const inRange = (n, low, high) => Number.isFinite(n) && n >= low && n <= high;
const invalid = () => { throw new Error('This view link is incomplete or invalid.'); };
const label = (value, max) => typeof value === 'string' && value.length <= max && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);

function snapshot(input) {
  // A link describes only the visible incident. Keep drafts, alternative lists,
  // authors, notes and editor credentials outside the URL.
  const data = {};
  for (const key of fields) if (input[key]?.length) data[key] = input[key];
  return data;
}

function readSnapshot(value) {
  if (!only(value, fields)) invalid();
  const result = validateScenario(value);
  return {...result, strandedTrains:result.strandedTrains ?? [], movementsEdited:true, includeSuggested:false};
}

function readCamera(camera) {
  if (!only(camera, ['view','zoom','scale','anchor','showTrainMarkers']) ||
      !['full','compact'].includes(camera.view) || !inRange(camera.zoom, .2, 2.5) ||
      !(camera.scale === null || inRange(camera.scale, .001, 20)) ||
      typeof camera.showTrainMarkers !== 'boolean') invalid();
  if (camera.anchor != null && !(only(camera.anchor,['location','y']) &&
      inRange(camera.anchor.location,0,1900) && inRange(camera.anchor.y,0,294))) invalid();
  return camera;
}

function decodePayload(data) {
  if (!only(data, ['v','name','context','scene','original','camera','trigger']) || data.v !== 1 ||
      !label(data.name,180) || !data.name.trim() || !label(data.context,4096)) invalid();
  const history = createScenarioHistory(readSnapshot(data.scene));
  const original = data.original === undefined ? history.present : createScenarioHistory(readSnapshot(data.original)).present;
  const preview = {name:data.name, context:data.context, shared:true, history, original};
  if (data.trigger !== undefined) {
    const t = data.trigger;
    if (!only(t, ['kind','index','group']) || !Number.isSafeInteger(t.index) ||
        !(t.kind === 'primary' && t.index === 0 || t.kind === 'alternative' && t.index > 0) ||
        !normalizeTriggerGroup(t.group) || conditionKey(t.group) !== conditionKey(JSON.parse(original))) invalid();
    preview.matchedTrigger = {kind:t.kind, index:t.index, group:normalizeTriggerGroup(t.group)};
  }
  return {preview, camera:readCamera(data.camera)};
}

// Re-screen all original movement specs on opening, including any that cannot
// run during the selected incident. Explicit-only views keep their source order.
export function sharedMovements({selected, suggested, displayed, explicitOnly, independent}) {
  if (independent) return snapshotDiagramMovements([], displayed);
  if (explicitOnly) return selected;
  if (suggested && !selected.length) return suggested;
  return snapshotDiagramMovements([...(suggested ?? []), ...selected], displayed);
}

export function makeViewLink(href, {name, context = '', scenario, original, camera, matchedTrigger}) {
  const scene = snapshot(scenario);
  const data = {v:1, name, context, scene, camera};
  if (original) {
    const baseline = snapshot(original);
    if (JSON.stringify(baseline) !== JSON.stringify(scene)) data.original = baseline;
  }
  if (matchedTrigger) data.trigger = matchedTrigger;
  decodePayload(data);
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  // Bound both encoding and parsing before converting the byte array.
  if (bytes.length > maxTokenLength * .75) throw new Error('This view is too large to copy as a link.');
  const encoded = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
    .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const address = new URL(href);
  address.search = '';
  address.hash = prefix + encoded;
  return address.href;
}

// null means ordinary app navigation. An invalid share must never silently
// open a different saved incident or pick up a previously signed-in draft.
export function readViewLink(hash) {
  if (!hash.startsWith(prefix)) return null;
  const token = hash.slice(prefix.length);
  try {
    if (token.length > maxTokenLength || !/^[A-Za-z0-9_-]+$/.test(token)) invalid();
    const binary = atob(token.replaceAll('-','+').replaceAll('_','/'));
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    return {...decodePayload(data), token};
  } catch {
    return {error:'This view link is incomplete or invalid.'};
  }
}
