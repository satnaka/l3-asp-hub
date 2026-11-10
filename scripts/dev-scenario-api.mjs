// Run beside Vite, whose /api proxy targets this server. Optionally set
// SCENARIO_DEV_DB to a SQLite file to retain QA scenarios between restarts.
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {createSqliteD1} from '../server/sqlite-d1.js';
import {handleScenarioRequest} from '../server/scenarios-api.js';

const db = createSqliteD1(process.env.SCENARIO_DEV_DB || ':memory:');
const port = Number(process.env.SCENARIO_DEV_PORT || 5194);
const server = createServer(async (incoming, outgoing) => {
  try {
    const origin = `http://${incoming.headers.host || '127.0.0.1:' + port}`;
    const options = {method:incoming.method,headers:incoming.headers};
    if (!['GET','HEAD'].includes(incoming.method)) {
      options.body = Readable.toWeb(incoming); options.duplex = 'half';
    }
    const request = new Request(new URL(incoming.url, origin), options);
    const result = await handleScenarioRequest(request, {SCENARIOS_DB:db});
    outgoing.writeHead(result.status, Object.fromEntries(result.headers));
    outgoing.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    outgoing.writeHead(500, {'Content-Type':'application/json'});
    outgoing.end(JSON.stringify({error:'Local scenario API could not process the request.'}));
  }
});
server.listen(port, '127.0.0.1', () => console.log(`Scenario API ready at http://127.0.0.1:${port}`));
function stop() { server.close(() => { db.close(); process.exit(0); }); }
process.once('SIGINT', stop); process.once('SIGTERM', stop);
