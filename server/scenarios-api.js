import {handleTan,publishedGuard,publishedParams} from './scenario-tan.js';
import {ApiError, allowedKeys, object, validateId, validateRevision, validateScenario, validateText, validateTimestamp} from './scenario-validation.js';
import {requireAuth,requireSameOrigin} from './auth-api.js';
import {conditionKey, normalizeTriggerGroup} from '../src/domain/scenarioTriggers.js';

const MAX_BODY_BYTES = 64 * 1024;
const knownOrigins = new Set([
  'https://l3-asp-hub.pages.dev',
  'https://riyadh-line3-asp-studio.thrivingrobin.chatgpt.site',
  'http://localhost:5193', 'http://127.0.0.1:5193',
]);
const rowColumns = 'id, name, description, scenario_json, created_at, updated_at, revision, published_at, approved_by';
const notFound = () => new ApiError(404, 'not_found', 'This scenario is no longer in the unpublished library.');
const conflict = (message = 'This scenario changed or was deleted by another user. Reopen it or save your changes as a copy.') => new ApiError(409, 'revision_conflict', message);

function record(row) {
  return {id:row.id, name:row.name, description:row.description, scenario:JSON.parse(row.scenario_json),
    createdAt:row.created_at, updatedAt:row.updated_at, revision:row.revision,
    ...(row.published_at ? {publishedAt:row.published_at, approvedBy:row.approved_by} : {})};
}
async function getScenario(db, id) {
  const row = await db.prepare(`SELECT ${rowColumns} FROM shared_scenarios WHERE id=? AND deleted_at IS NULL`).bind(id).first();
  if (!row) throw notFound();
  return record(row);
}
function response(body, status, origin) {
  const headers = new Headers({'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff', 'Vary':'Origin'});
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  return new Response(status === 204 ? null : JSON.stringify(body), {status, headers});
}
async function jsonBody(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) {
    throw new ApiError(415, 'json_required', 'Send scenario changes as application/json.');
  }
  const contentLength = Number(request.headers.get('Content-Length'));
  if (contentLength > MAX_BODY_BYTES) throw new ApiError(413, 'body_too_large', 'Scenario data is too large.');
  if (!request.body) throw new ApiError(400, 'invalid_json', 'A JSON body is required.');
  const reader = request.body.getReader();
  const chunks = []; let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new ApiError(413, 'body_too_large', 'Scenario data is too large.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return object(JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes)), 'Request'); }
  catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, 'invalid_json', 'Enter valid JSON scenario data.');
  }
}
function fields(body) {
  return {
    name:validateText(body.name, 'Scenario name', 90, true),
    description:validateText(body.description ?? '', 'Notes', 600),
    scenario_json:JSON.stringify(validateScenario(body.scenario)),
  };
}
async function listScenarios(db, url) {
  const rawLimit = url.searchParams.get('limit');
  const limit = rawLimit === null ? 200 : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new ApiError(400, 'invalid_input', 'Page size must be between 1 and 200.');
  const cursor = url.searchParams.has('cursor') ? validateId(url.searchParams.get('cursor')) : '';
  const scope = url.searchParams.get('scope') ?? 'draft';
  if (!['draft','published','all'].includes(scope)) throw new ApiError(400, 'invalid_input', 'Unknown library.');
  const filter = scope === 'all' ? '' : scope === 'published' ? 'AND published_at IS NOT NULL' : 'AND published_at IS NULL';
  const {results} = await db.prepare(`SELECT ${rowColumns} FROM shared_scenarios WHERE deleted_at IS NULL ${filter} AND id > ? ORDER BY id LIMIT ?`).bind(cursor, limit + 1).all();
  const rows = results.slice(0, limit);
  return {items:rows.map(record), nextCursor:results.length > limit ? rows.at(-1).id : null};
}
async function createScenario(db, body) {
  allowedKeys(body, ['id', 'name', 'description', 'scenario', 'imported', 'createdAt', 'updatedAt'], 'Request');
  if (body.imported !== undefined && typeof body.imported !== 'boolean') throw new ApiError(400, 'invalid_input', 'Imported must be true or false.');
  if (body.imported !== true && ('createdAt' in body || 'updatedAt' in body)) throw new ApiError(400, 'invalid_input', 'Save dates are assigned by the unpublished library.');
  const data = fields(body); const now = Date.now();
  const id = body.id === undefined ? crypto.randomUUID() : validateId(body.id);
  const createdAt = body.imported === true ? validateTimestamp(body.createdAt ?? null, 'creation date') : now;
  const updatedAt = body.imported === true ? validateTimestamp(body.updatedAt ?? null, 'last edit date') : now;
  if (createdAt !== null && updatedAt !== null && createdAt > updatedAt) throw new ApiError(400, 'invalid_input', 'The last edit cannot precede creation.');
  const row = await db.prepare(`INSERT INTO shared_scenarios (id,name,description,scenario_json,created_at,updated_at,revision)
    VALUES (?,?,?,?,?,?,1) ON CONFLICT(id) DO NOTHING RETURNING ${rowColumns}`)
    .bind(id, data.name, data.description, data.scenario_json, createdAt, updatedAt).first();
  if (row) return {entry:record(row), created:true};
  const existing = await db.prepare(`SELECT ${rowColumns} FROM shared_scenarios WHERE id=? AND deleted_at IS NULL`).bind(id).first();
  // Retry an interrupted save using its retained client ID without duplicating
  // it. Imports also match their original timestamps. A different record or a
  // deletion is never overwritten by a retry.
  const sameContent = existing && existing.name === data.name && existing.description === data.description &&
    existing.scenario_json === data.scenario_json;
  const sameImportDates = body.imported !== true || (existing?.created_at === createdAt && existing?.updated_at === updatedAt);
  if (sameContent && sameImportDates) {
    return {entry:record(existing), created:false};
  }
  throw conflict();
}
async function updateScenario(db, id, body, session=null) {
  allowedKeys(body, ['name', 'description', 'scenario', 'revision', ...(session ? ['tan'] : [])], 'Request');
  const revision = validateRevision(body.revision);
  let scenario = object(body.scenario, 'Scenario');
  // An older tab may omit the field when editing a saved scenario. Only an
  // explicit list replaces the alternatives; [] removes all of them.
  if (scenario.alternativeTriggers === undefined) {
    const current = await db.prepare(`SELECT json_extract(scenario_json, '$.alternativeTriggers') AS triggers
      FROM shared_scenarios WHERE id=? AND revision=? AND deleted_at IS NULL`).bind(id, revision).first();
    if (current?.triggers) scenario = {...scenario, alternativeTriggers:JSON.parse(current.triggers)};
  }
  const data = fields({...body, scenario}); const now = Date.now();
  // One compare-and-swap statement closes the race between two users saving.
  // An unchanged save retains its last-edited date and revision.
  const row = await db.prepare(`UPDATE shared_scenarios SET name=?, description=?, scenario_json=?,
    updated_at=CASE WHEN name<>? OR description<>? OR scenario_json<>? THEN ? ELSE updated_at END,
    revision=revision+CASE WHEN ? OR name<>? OR description<>? OR scenario_json<>? THEN 1 ELSE 0 END
    WHERE id=? AND revision=? AND deleted_at IS NULL AND ${session ? publishedGuard('edit') : 'published_at IS NULL'} RETURNING ${rowColumns}`)
    .bind(data.name, data.description, data.scenario_json, data.name, data.description, data.scenario_json, now,
      session ? 1 : 0, data.name, data.description, data.scenario_json, id, revision, ...(session ? publishedParams('edit',body.tan,session) : [])).first();
  if (!row) throw conflict();
  return {entry:record(row)};
}
function requiredTrigger(value) {
  const group = normalizeTriggerGroup(value);
  if (!group) throw new ApiError(400, 'invalid_input', 'Select at least one valid trigger condition.');
  return group;
}
function checkTriggerAvailable(scenario, key, alternatives) {
  if (key === conditionKey(scenario) || alternatives.some(group => conditionKey(group) === key)) {
    throw new ApiError(409, 'trigger_exists', 'These conditions already trigger this scenario.');
  }
}
const triggerConflict = () => conflict('This scenario changed. Refresh it before changing its triggers.');
async function writeAlternatives(db, source, alternatives, publishedEdit = null) {
  const scenario = {...source.scenario};
  if (alternatives.length) scenario.alternativeTriggers = alternatives;
  else delete scenario.alternativeTriggers;
  // Keep the updated scenario within the same size limit as a regular edit.
  const editable = JSON.stringify({name:source.name, description:source.description, scenario, revision:source.revision + 1});
  if (new TextEncoder().encode(editable).length > MAX_BODY_BYTES) throw new ApiError(413, 'body_too_large', 'Scenario data is too large.');
  const row = await db.prepare(`UPDATE shared_scenarios SET scenario_json=?, updated_at=?, revision=revision+1
    WHERE id=? AND revision=? AND deleted_at IS NULL AND ${publishedEdit ? publishedGuard('edit') : 'published_at IS NULL'} RETURNING ${rowColumns}`)
    .bind(JSON.stringify(scenario), Date.now(), source.id, source.revision, ...(publishedEdit ?? [])).first();
  if (!row) {
    await getScenario(db, source.id); // A concurrent deletion returns 404.
    throw triggerConflict();
  }
  return {entry:record(row)};
}
async function addTrigger(db, id, body, session) {
  allowedKeys(body, ['revision', 'trigger', 'tan'], 'Request');
  const revision = validateRevision(body.revision);
  const trigger = requiredTrigger(body.trigger);
  const source = await getScenario(db, id);
  if (source.publishedAt && !body.tan) throw conflict('This published ASP requires TAN confirmation.');
  if (!source.publishedAt && body.tan) throw triggerConflict();
  const alternatives = source.scenario.alternativeTriggers ?? [];
  checkTriggerAvailable(source.scenario, conditionKey(trigger), alternatives);
  if (source.revision !== revision) throw triggerConflict();
  const publishedEdit = source.publishedAt ? publishedParams('edit', body.tan, session) : null;
  return writeAlternatives(db, source, [...alternatives, trigger], publishedEdit);
}
async function changeTrigger(db, id, body, method) {
  const removing = method === 'DELETE';
  allowedKeys(body, removing ? ['revision', 'original'] : ['revision', 'original', 'trigger'], 'Request');
  const revision = validateRevision(body.revision);
  const originalKey = conditionKey(requiredTrigger(body.original));
  const replacement = removing ? null : requiredTrigger(body.trigger);
  const source = await getScenario(db, id);
  if (source.publishedAt) throw conflict('This ASP is already published.');
  if (conditionKey(source.scenario) === originalKey) {
    throw new ApiError(400, 'primary_trigger', 'Choose an alternative trigger to edit or remove.');
  }
  const alternatives = [...(source.scenario.alternativeTriggers ?? [])];
  const index = alternatives.findIndex(group => conditionKey(group) === originalKey);
  if (index < 0) throw new ApiError(409, 'trigger_missing', 'This alternative trigger has been changed or removed.');
  if (source.revision !== revision) throw triggerConflict();
  if (removing) {
    alternatives.splice(index, 1);
  } else {
    const replacementKey = conditionKey(replacement);
    if (replacementKey === originalKey) return {entry:source};
    checkTriggerAvailable(source.scenario, replacementKey, alternatives);
    alternatives[index] = replacement;
  }
  return writeAlternatives(db, source, alternatives);
}
async function duplicateScenario(db, sourceId, body) {
  allowedKeys(body, ['id'], 'Request');
  const targetId = body.id === undefined ? undefined : validateId(body.id);
  if (targetId === sourceId) throw conflict();
  const source = await getScenario(db, sourceId);
  // Copy the current server record, never caller-supplied scenario content.
  return createScenario(db, {id:targetId, name:source.name.slice(0,85).trimEnd() + ' Copy',
    description:source.description, scenario:source.scenario});
}
async function deleteScenario(db, id, body, session=null) {
  allowedKeys(body, ['revision', ...(session ? ['tan'] : [])], 'Request');
  const revision = validateRevision(body.revision); const now = Date.now();
  const row = await db.prepare(`UPDATE shared_scenarios SET deleted_at=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=? AND deleted_at IS NULL AND ${session ? publishedGuard('delete') : 'published_at IS NULL'} RETURNING id`)
    .bind(now, now, id, revision, ...(session ? publishedParams('delete',body.tan,session) : [])).first();
  if (!row) throw conflict();
  return {deleted:true, id:row.id};
}

async function approveScenario(db, id, body, user) {
  allowedKeys(body, ['revision'], 'Request');
  const row = await db.prepare(`UPDATE shared_scenarios SET published_at=?, approved_by=?, revision=revision+1
    WHERE id=? AND revision=? AND published_at IS NULL AND deleted_at IS NULL RETURNING ${rowColumns}`)
    .bind(Date.now(), user.display_name, id, validateRevision(body.revision)).first();
  if (!row) throw conflict('This draft changed or is no longer unpublished. Refresh the library.');
  return {entry:record(row)};
}

// Every create, edit, approval and deletion appends a version. Check the same
// snapshot inside the write so a confirmation cannot apply to a newer draft.
const draftFilter = 'deleted_at IS NULL AND published_at IS NULL';
const libraryVersion = '(SELECT COALESCE(MAX(rowid),0) FROM shared_scenario_versions)';
async function draftSummary(db) {
  return db.prepare(`SELECT COUNT(*) AS count, ${libraryVersion} AS version FROM shared_scenarios WHERE ${draftFilter}`).first();
}
async function changeAllDrafts(db, action, body, user) {
  allowedKeys(body, ['count','version'], 'Request');
  if (!['delete','approve'].includes(action) || !Number.isSafeInteger(body.count) || body.count < 1
    || !Number.isSafeInteger(body.version) || body.version < 1) throw new ApiError(400,'invalid_input','Review the drafts before confirming.');
  const now = Date.now();
  const approve = action === 'approve';
  const change = approve ? 'published_at=?, approved_by=?' : 'deleted_at=?, updated_at=?';
  const result = await db.prepare(`WITH snapshot AS MATERIALIZED (
    SELECT COUNT(*) AS count, ${libraryVersion} AS version FROM shared_scenarios WHERE ${draftFilter}
  ) UPDATE shared_scenarios SET ${change}, revision=revision+1 WHERE ${draftFilter}
    AND EXISTS (SELECT 1 FROM snapshot WHERE count=? AND version=?)`)
    .bind(now, approve ? user.display_name : now, body.count, body.version).run();
  if (!result.meta.changes) throw conflict('The drafts changed. Review the updated library and confirm again.');
  return {count:body.count};
}

export async function handleScenarioRequest(request, env) {
  const url = new URL(request.url); const suppliedOrigin = request.headers.get('Origin');
  const allowedOrigin = suppliedOrigin && (suppliedOrigin === url.origin || knownOrigins.has(suppliedOrigin)) ? suppliedOrigin : null;
  try {
    if (suppliedOrigin && !allowedOrigin) throw new ApiError(403, 'origin_not_allowed', 'This website cannot change the unpublished library.');
    const match = /^\/api\/scenarios(?:\/([A-Za-z0-9_-]+)(?:\/(duplicate|triggers|approve|tan|published))?)?\/?$/.exec(url.pathname);
    if (!match) throw notFound();
    const id = match[1] ? validateId(match[1]) : null;
    const action = match[2];
    if (request.method === 'OPTIONS') {
      const result = response(null, 204, allowedOrigin);
      result.headers.set('Access-Control-Allow-Methods', suppliedOrigin === url.origin ? 'GET, POST, PUT, DELETE, OPTIONS' : 'GET, OPTIONS');
      result.headers.set('Access-Control-Allow-Headers', 'Content-Type');
      result.headers.set('Access-Control-Max-Age', '600');
      return result;
    }
    const db = env?.SCENARIOS_DB;
    if (!db) throw new ApiError(503, 'library_unavailable', 'The unpublished library is temporarily unavailable. Your draft is still on this device.');
    if (request.method === 'GET' && !action) {
      if (!id && url.searchParams.get('scope') === 'draft-summary') return response(await draftSummary(db), 200, allowedOrigin);
      if (!id) return response(await listScenarios(db, url), 200, allowedOrigin);
      return response({entry:await getScenario(db, id)}, 200, allowedOrigin);
    }
    if (['POST','PUT','DELETE'].includes(request.method)) {
      requireSameOrigin(request);
      // Visitors may explore a working copy, but every persistent write needs
      // an authenticated editor, including new saves, imports and duplicates.
      const user = await requireAuth(request,env);
      if (action === 'triggers' && request.method === 'POST') return response(await addTrigger(db,id,await jsonBody(request),user),200,allowedOrigin);
      if (action === 'tan' && ['POST','DELETE'].includes(request.method)) return response(await handleTan(db,id,await jsonBody(request),user,request.method),200,allowedOrigin);
      if (action === 'published' && request.method === 'PUT') return response(await updateScenario(db,id,await jsonBody(request),user),200,allowedOrigin);
      if (action === 'published' && request.method === 'DELETE') return response(await deleteScenario(db,id,await jsonBody(request),user),200,allowedOrigin);
      if (request.method === 'POST' && action === 'approve') return response(await approveScenario(db, id, await jsonBody(request), user), 200, allowedOrigin);
      if (request.method === 'POST' && !id && url.searchParams.has('bulk')) {
        return response(await changeAllDrafts(db, url.searchParams.get('bulk'), await jsonBody(request), user), 200, allowedOrigin);
      }
    }
    if (request.method === 'POST' && action === 'duplicate') {
      const {entry, created} = await duplicateScenario(db, id, await jsonBody(request));
      return response({entry}, created ? 201 : 200, allowedOrigin);
    }
    if (action === 'triggers' && (request.method === 'PUT' || request.method === 'DELETE')) {
      return response(await changeTrigger(db, id, await jsonBody(request), request.method), 200, allowedOrigin);
    }
    if (request.method === 'POST' && !id) {
      const {entry, created} = await createScenario(db, await jsonBody(request));
      return response({entry}, created ? 201 : 200, allowedOrigin);
    }
    if (request.method === 'PUT' && id && !action) return response(await updateScenario(db, id, await jsonBody(request)), 200, allowedOrigin);
    if (request.method === 'DELETE' && id && !action) return response(await deleteScenario(db, id, await jsonBody(request)), 200, allowedOrigin);
    throw new ApiError(405, 'method_not_allowed', 'This action is not supported.');
  } catch (error) {
    if (error instanceof ApiError) return response({error:error.message, code:error.code}, error.status, allowedOrigin);
    // Log only an event and pathname, never scenario names, notes or payloads.
    console.error(JSON.stringify({event:'scenario_api_error', method:request.method, path:url.pathname}));
    return response({error:'Could not reach the unpublished library. Your changes have not been discarded.', code:'library_unavailable'}, 503, allowedOrigin);
  }
}
