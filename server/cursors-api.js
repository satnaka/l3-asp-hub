import {getOptionalSession,requireSameOrigin} from './auth-api.js';
import {ApiError} from './scenario-validation.js';
import {CURSOR_BRIDGE_URL,CURSOR_SESSION_HEADER} from './cursor-protocol.js';

function failure(status,code,message) {
  return Response.json({code,error:message},{status,headers:{'Cache-Control':'no-store','Vary':'Origin, Cookie'}});
}

export async function handleCursorsRequest(request,env) {
  try {
    if (request.method !== 'GET') return failure(405,'method_not_allowed','Use a WebSocket connection.');
    requireSameOrigin(request);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return failure(426,'websocket_required','Use a WebSocket connection.');
    if (!env?.SCENARIOS_DB || !env?.CURSOR_ROOM) return failure(503,'cursors_unavailable','Live cursors are temporarily unavailable.');
    const session = await getOptionalSession(request,env);
    // Start from an empty header set. Never forward cookies, client identity,
    // or any spoofed bridge headers to the namespace-bound Durable Object.
    const headers = new Headers({Upgrade:'websocket'});
    if (session) headers.set(CURSOR_SESSION_HEADER,session.token_hash);
    const room = env.CURSOR_ROOM.getByName('dashboard:' + new URL(request.url).origin);
    return await room.fetch(new Request(CURSOR_BRIDGE_URL,{headers}));
  } catch (error) {
    if (error instanceof ApiError) return failure(error.status,error.code,error.message);
    console.error(JSON.stringify({event:'cursor_bridge_unavailable'}));
    return failure(503,'cursors_unavailable','Live cursors are temporarily unavailable.');
  }
}
