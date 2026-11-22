import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateMovement } from './manualMovements.js';
import { buildScene, routePose, trainPose } from '../map/geometry.js';
import { TRAIN_CLEARANCE, scheduleTrains } from '../map/trafficAnimation.js';

const did = mission => evaluateMovement({ kind: 'mission', mission }).service;
const shuttle = (from, to, track) => evaluateMovement({ kind: 'shuttle', from, to, track }).service;

function verifyCycle(routes) {
  const moving = new Set();
  for (let step = 0; step < 1800; step++) {
    const phase = step / 1800;
    const poses = routes.map(route => routePose(route, phase));
    for (let i = 0; i < poses.length; i++) {
      const a = poses[i];
      if (!a.visible) continue;
      const next = routePose(routes[i], phase + 0.00001);
      if (next.visible && Math.hypot(next.x - a.x, next.y - a.y) > 0.00001) moving.add(i);
      for (const b of poses.slice(i + 1)) {
        if (b.visible) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= TRAIN_CLEARANCE - 1e-7,
          'Train icons approach each other at phase ' + phase);
      }
    }
  }
  assert.equal(moving.size, routes.length, 'Every service gets to move');
  for (const route of routes) assert.deepEqual(routePose(route, 0), routePose(route, 1));
}

test('unpassable round trips take turns while traffic on the other track keeps moving', () => {
  const services = [did(1331), did(2226), shuttle('3A1', '3B1', 2)];
  for (const [view, width] of [['compact', 640], ['compact', 1100], ['full', undefined]]) {
    const {routes, cycleSeconds} = buildScene({}, {services}, view, width, true);
    assert.deepEqual(routes[0].playbackWindows, ['running', 'queued']);
    assert.deepEqual(routes[1].playbackWindows, ['queued', 'running']);
    assert.deepEqual(routes[2].playbackWindows, ['running', 'running']);
    assert.equal(cycleSeconds, view === 'full' ? 64 : 40);
    for (const phase of [0, 0.5 - 1e-9, 0.5, 0.5 + 1e-9, 1 - 1e-9, 1]) {
      assert.equal(routes.filter(route => routePose(route, phase).visible).length, 2);
    }
    verifyCycle(routes);
  }
});

test('two DIDs tracing the same loop run together with separated departures', () => {
  for (const view of ['compact', 'full']) {
    const {routes, cycleSeconds} = buildScene({}, {services: [did(1586), did(1617)]}, view, 640, true);
    assert.equal(cycleSeconds, view === 'full' ? 32 : 20);
    assert.notEqual(routes[0].phaseOffset, routes[1].phaseOffset);
    verifyCycle(routes);
  }
});

test('crossing and partially shared routes stay separated during turnbacks and circuit handovers', () => {
  const services = [did(1539), did(1533), shuttle('3A2', '3D1', 1), shuttle('3A1', '3E2', 2)];
  for (const view of ['compact', 'full']) verifyCycle(buildScene({}, {services}, view, 640, true).routes);
});

test('collision detection covers a diagonal crossing between frames', () => {
  // A diagonal crossing inside two very long, straight legs can be missed
  // by a fixed-grid distance check. Its time is not a frame boundary.
  const diagramRoute = (from, to) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    return {path: {points: [from, to, from], pixels: [length, length], lengths: [0, length, 2*length], total: 2*length}};
  };
  const a = diagramRoute([0, 0], [1_000_000, 100]);
  const b = diagramRoute([0, 63], [1_000_000, -37]);
  scheduleTrains([a, b]);
  assert.ok(a.phaseOffset !== b.phaseOffset || a.playbackWindows, 'Original schedules cross at 15.75%');
  verifyCycle([a, b]);
});

test('single train keeps its original path, dwell and cycle time', () => {
  const {routes: [route], cycleSeconds} = buildScene({}, {services: [did(1539)]});
  assert.equal(cycleSeconds, 20);
  for (const phase of [-0.25, 0, 0.1, 0.5, 0.999, 1, 2.25]) {
    assert.deepEqual(routePose(route, phase), {...trainPose(route.path, phase), visible: true});
  }
});

test('staggered departures return from staging at a real platform', () => {
  const {routes} = buildScene({}, {services: [did(1539), did(1563), did(1597)]}, 'compact', 640, true);
  const staged = routes.find(route => route.phaseOffset && route.playbackWindows?.includes('queued'));
  assert.ok(staged, 'The fixture has a nonzero offset and a queued window');
  const start = routePose(staged, 0);
  assert.ok(staged.service.waypoints.some((step, i) => step.station &&
    Math.hypot(staged.path.points[i][0] - start.x, staged.path.points[i][1] - start.y) < 1e-7));
  const parked = routes.find(route => route.playbackWindows?.includes('parked'));
  assert.ok(parked);
  const index = parked.playbackWindows.indexOf('parked'), count = parked.playbackWindows.length;
  const waiting = routePose(parked, (index + 0.1) / count);
  assert.ok(waiting.visible);
  assert.deepEqual(routePose(parked, (index + 0.9) / count), waiting);
  verifyCycle(routes);
});
