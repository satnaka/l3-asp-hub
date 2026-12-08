import {ApiError, allowedKeys, validateRevision, validateId} from './scenario-validation.js';

const reviewMs = 30_000;
const finishMs = 120_000;
const expired = () => new ApiError(409,'tan_unavailable','This confirmation expired or the ASP changed. Request a new code.');

export async function handleTan(db, id, body, session, method) {
  if (method === 'DELETE') {
    allowedKeys(body,['tan'],'Request');
    await db.prepare('DELETE FROM scenario_tans WHERE id=? AND session_hash=? AND scenario_id=?')
      .bind(validateId(body.tan),session.token_hash,id).run();
    return {cancelled:true};
  }
  if (body.step === 'request') {
    allowedKeys(body,['step','action','revision'],'Request');
    if (!['edit','delete'].includes(body.action)) throw new ApiError(400,'invalid_input','Choose edit or delete.');
    const tan = crypto.randomUUID();
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6,'0');
    const expiresAt = Date.now() + reviewMs;
    const row = await db.prepare(`INSERT OR REPLACE INTO scenario_tans(id,session_hash,scenario_id,revision,action,code,expires_at)
      SELECT ?,?,id,revision,?,?,? FROM shared_scenarios
      WHERE id=? AND revision=? AND published_at IS NOT NULL AND deleted_at IS NULL RETURNING id`)
      .bind(tan,session.token_hash,body.action,code,expiresAt,id,validateRevision(body.revision)).first();
    if (!row) throw expired();
    return {tan,code,expiresAt,serverTime:Date.now(),finishBy:expiresAt+finishMs};
  }
  const tan = validateId(body.tan);
  if (body.step === 'verify') {
    allowedKeys(body,['step','tan','code'],'Request');
    if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) throw new ApiError(400,'invalid_code','Enter the six-digit code.');
    const row = await db.prepare(`UPDATE scenario_tans SET verified=1,code=NULL
      WHERE id=? AND session_hash=? AND scenario_id=? AND code=? AND expires_at>? RETURNING id`)
      .bind(tan,session.token_hash,id,body.code,Date.now()).first();
    if (!row) throw new ApiError(409,'invalid_code','The code is incorrect or has expired.');
    return {verified:true};
  }
  if (body.step === 'edit') {
    allowedKeys(body,['step','tan'],'Request');
    const now = Date.now();
    const row = await db.prepare(`UPDATE scenario_tans SET editing=1
      WHERE id=? AND session_hash=? AND scenario_id=? AND action='edit' AND verified=1
      AND expires_at<=? AND expires_at>? AND EXISTS (SELECT 1 FROM shared_scenarios s
        WHERE s.id=scenario_tans.scenario_id AND s.revision=scenario_tans.revision AND s.deleted_at IS NULL) RETURNING id`)
      .bind(tan,session.token_hash,id,now,now-finishMs).first();
    if (!row) throw expired();
    return {editing:true};
  }
  throw new ApiError(400,'invalid_input','Unknown confirmation step.');
}

export function publishedGuard(action) {
  // A successful edit advances the revision, consuming the grant atomically.
  const state = action === 'edit' ? "action='edit' AND editing=1" : "action='delete' AND expires_at<=? AND expires_at>?";
  return `published_at IS NOT NULL AND EXISTS (SELECT 1 FROM scenario_tans t WHERE t.id=? AND t.session_hash=?
    AND t.scenario_id=shared_scenarios.id AND t.revision=shared_scenarios.revision AND t.verified=1 AND ${state})`;
}
export function publishedParams(action,tan,session) {
  const now = Date.now();
  return [validateId(tan),session.token_hash,...(action==='delete'?[now,now-finishMs]:[])];
}
