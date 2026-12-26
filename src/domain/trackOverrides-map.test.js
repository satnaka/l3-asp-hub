import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, getEditableTrackBlocks, toggleTrackBlock } from '../../tests/fixtures/published-engine.js';
import { buildScene } from '../map/geometry.js';

const gapStations = ['3B2', '3C2', '3D3'];
const defaultPlatforms = gapStations.flatMap(station => [1, 2].map(track => station + '-' + track));
const variants = [
  ['Compact Dashboard', 'compact', 532, true],
  ['Compact GIF', 'compact', undefined, false],
  ['Full Line Dashboard', 'full', undefined, false],
  ['Full Line GIF', 'full-gif', undefined, false],
];
const platformAlerts = scene => scene.alerts.filter(alert => alert.kind === 'platform')
  .map(alert => alert.station + '-' + alert.track).sort();

function scenes(scenario, services = undefined) {
  const result = evaluate(scenario);
  const drawing = services === undefined ? result : { ...result, services };
  return variants.map(([name, view, width, fit]) => [name, buildScene(scenario, drawing, view, width, fit)]);
}

test('reopening an inferred ASP 04 platform updates dashboard and GIF outages and pulse tiles', () => {
  for (const point of ['P05', 'P06']) {
    const original = { failedPoints: [point] };
    const changed = toggleTrackBlock(original, '3C2', 2);
    const expected = defaultPlatforms.filter(platform => platform !== '3C2-2').sort();
    for (const services of [undefined, []]) for (const [name, scene] of scenes(changed, services)) {
      assert.deepEqual([...scene.outages].sort(), expected, `${point} ${name}: reopened track stays clear`);
      assert.deepEqual(platformAlerts(scene), expected, `${point} ${name}: GIF pulse tiles match outages`);
      assert.deepEqual(scene.alerts.filter(alert => alert.kind === 'point').map(alert => alert.id), [point]);
      for (const station of gapStations) assert.ok(scene.stations.includes(station), `${name}: ${station} stays clickable`);
    }
    for (const [name, scene] of scenes(original)) {
      assert.deepEqual([...scene.outages].sort(), defaultPlatforms.slice().sort(), `${name}: default scenario stays intact`);
    }
    const restored = toggleTrackBlock(changed, '3C2', 2);
    for (const [name, scene] of scenes(restored)) {
      assert.deepEqual([...scene.outages].sort(), defaultPlatforms.slice().sort(), `${name}: toggling again restores the blockage`);
    }
  }
});

test('clearing legacy track blocks leaves no station alerts or forced compact layout', () => {
  for (const point of ['P05', 'P06']) {
    const original = { failedPoints: [point] };
    const cleared = getEditableTrackBlocks(original).reduce(
      (scenario, block) => toggleTrackBlock(scenario, block.station, block.track), original,
    );
    assert.deepEqual(getEditableTrackBlocks(cleared), []);
    assert.deepEqual(cleared.failedPoints, [point]);
    for (const services of [undefined, []]) for (const [name, view, width, fit] of variants) {
      const result = evaluate(cleared);
      const drawing = services === undefined ? result : { ...result, services };
      const scene = buildScene(cleared, drawing, view, width, fit);
      const explicitOnly = buildScene({failedPoints:[point]}, drawing, view, width, fit);
      assert.deepEqual([...scene.outages], [], `${name}: no reopened platform remains red`);
      assert.deepEqual(platformAlerts(scene), [], `${name}: no platform pulse remains in the GIF scene`);
      assert.deepEqual(scene.stations, explicitOnly.stations, `${name}: legacy overrides do not change layout`);
    }
  }
});

test('editable track overrides preserve independent RA, TP, and explicit station restrictions', () => {
  const original = { failedPoints: ['P06'], ra: [1], tp: [17], blockedTracks: [{ station: '3A2', track: 1 }] };
  const changed = toggleTrackBlock(original, '3C2', 2);
  assert.deepEqual(changed.ra, [1]);
  assert.deepEqual(changed.tp, [17]);
  for (const [name, scene] of scenes(changed)) {
    assert.equal(scene.outages.has('3C2-2'), false, name);
    assert.equal(scene.outages.has('3C2-1'), true, name);
    assert.equal(scene.outages.has('3A2-1'), true, `${name}: unrelated selected track remains blocked`);
    for (const station of ['3A1', '3K1']) for (const track of [1, 2]) {
      assert.ok(scene.outages.has(station + '-' + track), `${name}: ${station} protection remains active`);
    }
  }
});
