// Local-only API + hibernating Durable Object runtime. No production bindings.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {hashPassword} from '../server/auth-crypto.js';

const root = fileURLToPath(new URL('../',import.meta.url));
const modules = ['server/auth-api.js','server/auth-crypto.js','server/scenario-validation.js',
  'server/scenarios-api.js','server/scenario-tan.js','server/cursor-room.js','server/cursor-protocol.js','server/cursors-api.js',
  'src/domain/catalog.js','src/domain/network.js','src/domain/scenarioTriggers.js','src/domain/strandedTrains.js'].map(path=>({type:'ESModule',path:root+path}));
const entry = `import {handleAuthRequest} from '../server/auth-api.js';
import {handleCursorsRequest} from '../server/cursors-api.js';
import {handleScenarioRequest} from '../server/scenarios-api.js';
export default {fetch(request,env){const path=new URL(request.url).pathname;
return path==='/api/cursors'?handleCursorsRequest(request,env):path.startsWith('/api/auth/')?handleAuthRequest(request,env):handleScenarioRequest(request,env);}};`;
const database = {SCENARIOS_DB:'local-live-scenarios'};
const mf = new Miniflare(convertV4MiniflareOptions({
  host:'127.0.0.1',port:Number(process.env.SCENARIO_DEV_PORT || 5194),
  workers:[{
    name:'pages',compatibilityDate:'2026-11-10',modules:[{type:'ESModule',path:root+'scripts/.live-entry.js',contents:entry},...modules],
    d1Databases:database,bindings:{AUTH_PEPPER:process.env.AUTH_PEPPER || crypto.randomUUID()+crypto.randomUUID()},
    durableObjects:{CURSOR_ROOM:{className:'CursorRoom',scriptName:'cursors',useSQLite:true}},
  },{
    name:'cursors',compatibilityDate:'2026-11-10',modules:[{type:'ESModule',path:root+'workers/live-cursors.js'},...modules],
    d1Databases:database,durableObjects:{CURSOR_ROOM:{className:'CursorRoom',useSQLite:true}},
  }],
}));
const db = await mf.getD1Database('SCENARIOS_DB','pages');
for (const file of ['0001_shared_scenarios.sql','0002_editor_accounts.sql','0003_test13a_alternative_trigger.sql','0004_publish_scenarios.sql','0005_scenario_tans.sql']) {
  const sql = (await readFile(root+'migrations/'+file,'utf8')).replace(/^--.*$/gm,'').replace(/\n/g,' ');
  await db.exec(sql);
}
if (process.env.DEV_ADMIN_PASSWORD && process.env.AUTH_PEPPER) {
  const now = Date.now();
  await db.prepare(`INSERT INTO auth_users(id,username,display_name,role,password_hash,created_at,updated_at)
    VALUES(?,?,'Local Administrator','admin',?,?,?)`)
    .bind(crypto.randomUUID(),process.env.DEV_ADMIN_USERNAME || 'admin',await hashPassword(process.env.DEV_ADMIN_PASSWORD,process.env.AUTH_PEPPER),now,now).run();
}
console.log('Live scenario API ready at '+await mf.ready);
let stopping = false;
async function stop(){if(stopping)return;stopping=true;await mf.dispose();process.exit(0);}
process.once('SIGINT',stop);process.once('SIGTERM',stop);
