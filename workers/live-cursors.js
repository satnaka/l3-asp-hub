import {DurableObject} from 'cloudflare:workers';
import {CursorRoomCore} from '../server/cursor-room.js';

export class CursorRoom extends DurableObject {
  constructor(ctx,env) { super(ctx,env); this.room = new CursorRoomCore(ctx,env); }
  fetch(request) { return this.room.fetch(request); }
  webSocketMessage(ws,message) { return this.room.webSocketMessage(ws,message); }
  webSocketClose(ws) { return this.room.webSocketClose(ws); }
  webSocketError(ws) { return this.room.webSocketError(ws); }
}

// The namespace binding is the only entry point. Public Worker URLs must never
// be able to impersonate the Pages bridge by setting internal headers.
export default {fetch:() => new Response('Not found',{status:404})};
