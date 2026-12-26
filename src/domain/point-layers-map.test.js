import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {buildGifScene, buildScene, colorsFor} from '../map/geometry.js';
import {emptyScenario, evaluate, POINTS} from './simulatorEngine.js';

test('routes paint above turnout markers and below station nodes in the simulator and GIF', async () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const cacheDir = await mkdtemp(join(tmpdir(), 'line3-point-layers-'));
  const server = await createServer({root, cacheDir, configFile:false, appType:'custom',
    resolve:{alias:{'@':join(root, 'src')}}, optimizeDeps:{noDiscovery:true, include:[]},
    server:{middlewareMode:true, watch:null}});
  try {
    const {TrackDrawing} = await server.ssrLoadModule('/src/map/TrackDrawing.jsx');
    const scenario = emptyScenario();
    const result = evaluate(scenario);
    for (const view of ['compact', 'full']) {
      for (const studio of [true, false]) {
        const scene = studio ? buildScene(scenario, result, view, 894, true) : buildGifScene(scenario, result, view);
        const props = {scene, studio, colors:colorsFor('dark', scene.routes), onPointClick:studio ? () => {} : undefined};
        const svg = renderToStaticMarkup(React.createElement(TrackDrawing, props));
        const route = svg.match(/<g\b[^>]*data-service-route="did-1539"[^>]*>/);
        const label = view + (studio ? ' simulator' : ' GIF');
        assert.ok(route, label);
        assert.match(route[0], /pointer-events="none"/, label);
        const [behind, ahead] = svg.split(route[0]);
        assert.ok(scene.points.length > 0, label);
        if (view === 'full') assert.equal(scene.points.length, POINTS.length, label);
        assert.equal([...behind.matchAll(/class="l3-point-ring"/g)].length, scene.points.length, label);
        assert.equal([...behind.matchAll(/class="l3-point-dot"/g)].length, scene.points.length, label);
        assert.equal([...ahead.matchAll(/class="l3-station-node"/g)].length, scene.stations.length * 2, label);
      }
    }
  } finally {
    await server.close();
    await rm(cacheDir, {recursive:true, force:true});
  }
});
