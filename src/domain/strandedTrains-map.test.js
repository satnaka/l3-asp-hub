import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, PLANS } from './engine.js';
import { STATIONS } from './network.js';
import { interstationSegments } from './strandedTrains.js';
import { buildScene, displayStationX, railY } from '../map/geometry.js';

const modes = [
  ['Compact Dashboard', 'compact', 532, true],
  ['Compact GIF', 'compact', undefined, false],
  ['Full-Line GIF', 'full', undefined, false],
];

test('interstation click intervals follow real adjacent stations on both displayed rails', () => {
  for (const [, view, width, fit] of modes) {
    const scene = buildScene({}, { services: [] }, view, width, fit);
    assert.equal(scene.interstationSegments.length, (STATIONS.length - 1) * 2);
    for (const track of [1, 2]) {
      const actual = scene.interstationSegments.filter(segment => segment.track === track);
      assert.deepEqual(actual.map(({ from, to }) => [from, to]), interstationSegments(track).map(({ from, to }) => [from, to]));
      for (const segment of actual) {
        assert.equal(segment.x1, scene.x(displayStationX(segment.from, track)));
        assert.equal(segment.x2, scene.x(displayStationX(segment.to, track)));
        assert.equal(segment.y, railY(track));
        assert.ok(segment.x2 > segment.x1);
      }
    }
  }
});

test('stranded positions stay between their displayed endpoints in dashboard and GIF scenes', () => {
  for (const track of [1, 2]) for (const gap of interstationSegments(track)) {
    const marker = { id: 'stranded-test', from: gap.from, to: gap.to, track, position: .37 };
    const scenario = { strandedTrains: [marker] };
    for (const [name, view, width, fit] of modes) {
      const scene = buildScene(scenario, { services: [] }, view, width, fit);
      const rendered = scene.strandedTrains[0];
      const segment = scene.interstationSegments.find(item => item.from === gap.from && item.to === gap.to && item.track === track);
      assert.ok(scene.stations.includes(gap.from) && scene.stations.includes(gap.to), name);
      assert.ok(segment.visible, name);
      assert.ok(!scene.breaks.some(x => x > segment.x1 && x < segment.x2), name + ': no omitted section inside marker gap');
      assert.deepEqual(rendered.pose, { x: segment.x1 + (segment.x2 - segment.x1) * .37, y: railY(track), angle: 0 });
      assert.deepEqual(scene.alerts, [{ kind: 'stranded-train', id: marker.id, x: rendered.x, y: rendered.y }], name + ': marker-only scenes retain a GIF pulse');
      assert.deepEqual(scene.routes, []);
      assert.equal(scene.outages.size, 0);
    }
    assert.deepEqual(scenario, { strandedTrains: [marker] });
  }
});

test('stranded train markers do not alter plan evaluation, routes or blocked platforms', () => {
  const marker = { id: 'stranded-reference', from: '3F1', to: '3F2', track: 2, position: .5 };
  for (const plan of PLANS) {
    const original = { plan: plan.id };
    const marked = { ...original, strandedTrains: [marker] };
    const result = evaluate(original);
    assert.deepEqual(evaluate(marked), result, 'ASP ' + plan.id);
    const before = buildScene(original, result, 'full');
    const after = buildScene(marked, result, 'full');
    assert.deepEqual(after.routes, before.routes, 'ASP ' + plan.id + ': movement geometry unchanged');
    assert.deepEqual(after.outages, before.outages, 'ASP ' + plan.id + ': outage rules unchanged');
  }
});

test('invalid marker data is not rendered as a guessed position', () => {
  const scene = buildScene({ strandedTrains: [
    { id: 'bad-gap', from: '3A1', to: '3K1', track: 1, position: .5 },
    { id: 'bad-track', from: '3A1', to: '3A2', track: 0, position: .5 },
    { id: 'bad-position', from: '3A1', to: '3A2', track: 1, position: NaN },
  ] }, { services: [] });
  assert.deepEqual(scene.strandedTrains, []);
  assert.deepEqual(scene.alerts, []);
});
