// User-created scenarios are stored separately from the read-only ASP catalogue.
// All timestamps are supplied by the caller so migration never invents history.
import {normaliseStrandedTrains} from './strandedTrains.js';
import {normalizeAlternativeTriggers} from './scenarioTriggers.js';

const validTimestamp = value => Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
const timestamp = value => validTimestamp(value) ? value : null;
const text = value => typeof value === 'string' ? value.trim() : '';
const clone = value => structuredClone(value);

export function normalizeSavedScenarios(raw, normalizeScenario) {
  if (typeof normalizeScenario !== 'function') throw new TypeError('A scenario normalizer is required.');
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).flatMap(record => {
    const id = text(record?.id), name = text(record?.name);
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    const legacyTime = timestamp(record.when);
    const createdAt = timestamp(record.createdAt) ?? legacyTime;
    const updatedAt = timestamp(record.updatedAt) ?? legacyTime;
    return [{id, name, description:text(record.description), createdAt, updatedAt,
      ...(timestamp(record.publishedAt) ? {publishedAt:record.publishedAt, approvedBy:text(record.approvedBy)} : {}),
      ...(Number.isSafeInteger(record.revision)&&record.revision>0?{revision:record.revision}:{}),
      scenario:clone(normalizeScenario(record.scenario))}];
  });
}

// Selections are sets, whereas movement order determines presentation and each
// shuttle's from/to determines its first departure. Keep those distinctions.
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).sort().map(key => [key, stable(value[key])]),
  );
  return value;
}
const list = value => Array.isArray(value) ? value : [];
const orderedSet = values => [...new Set(values)].sort((a,b) => String(a).localeCompare(String(b), 'en', {numeric:true}));

export function scenarioSnapshot(scenario = {}) {
  const blocks = list(scenario.blockedTracks).map(stable);
  const uniqueBlocks = [...new Set(blocks.map(block => JSON.stringify(block)))].sort().map(block => JSON.parse(block));
  const {alternativeTriggers, ...configuration} = scenario;
  // The snapshot also backs Undo/Redo. Keep an alternative while users edit
  // through a primary selection that temporarily equals that alternative.
  const triggers = normalizeAlternativeTriggers(alternativeTriggers);
  return JSON.stringify(stable({
    ...configuration,
    ...(triggers.length ? {alternativeTriggers:triggers} : {}),
    failedPoints:orderedSet(list(scenario.failedPoints)),
    ra:orderedSet(list(scenario.ra)),
    tp:orderedSet(list(scenario.tp)),
    blockedTracks:uniqueBlocks,
    plan:scenario.plan ?? null,
    movements:list(scenario.movements),
    strandedTrains:normaliseStrandedTrains(scenario.strandedTrains),
    includeSuggested:scenario.includeSuggested === true,
    emptyStart:scenario.emptyStart === true,
  }));
}

export function scenarioRecordRevision(record) {
  if (!record) return null;
  if (Number.isSafeInteger(record.revision) && record.revision > 0) return 'shared:' + record.revision;
  return JSON.stringify({id:record.id, name:record.name, description:text(record.description),
    createdAt:timestamp(record.createdAt), updatedAt:timestamp(record.updatedAt),
    scenario:scenarioSnapshot(record.scenario)});
}

export function assertScenarioRevision(items, id, expectedRevision) {
  const current = items.find(item => item.id === id);
  if (!current || scenarioRecordRevision(current) !== expectedRevision) {
    throw new Error('This scenario changed elsewhere. Reopen it or save your changes as a copy.');
  }
  return current;
}

export function saveScenarioRecord(items, {id, name, description = '', scenario, now, newId}) {
  const cleanedName = text(name), cleanedDescription = text(description);
  if (!cleanedName) throw new Error('Enter a scenario name.');
  if (!validTimestamp(now)) throw new Error('A valid save time is required.');
  const current = id ? items.find(item => item.id === id) : null;
  if (id && !current) throw new Error('This scenario is no longer in your library. Save it as a copy.');
  if (current && current.name === cleanedName && text(current.description) === cleanedDescription &&
      scenarioSnapshot(current.scenario) === scenarioSnapshot(scenario)) {
    return {items, entry:current};
  }
  const nextId = current?.id ?? text(typeof newId === 'function' ? newId() : newId);
  if (!nextId || (!current && items.some(item => item.id === nextId))) throw new Error('A new unique scenario ID is required.');
  const entry = {id:nextId, name:cleanedName, description:cleanedDescription,
    createdAt:current ? timestamp(current.createdAt) : now, updatedAt:now, scenario:clone(scenario)};
  return {items:current ? items.map(item => item.id === current.id ? entry : item) : [entry, ...items], entry};
}

export function duplicateScenarioRecord(items, id, {now, newId}) {
  const current = items.find(item => item.id === id);
  if (!current) throw new Error('This scenario is no longer in your library.');
  return saveScenarioRecord(items, {name:current.name + ' Copy', description:current.description,
    scenario:current.scenario, now, newId});
}

const riyadhFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Asia/Riyadh', day:'2-digit', month:'short', year:'numeric',
  hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23',
});

export function formatScenarioTime(value) {
  return validTimestamp(value) ? riyadhFormatter.format(value) + ' KSA' : 'Not Recorded';
}
