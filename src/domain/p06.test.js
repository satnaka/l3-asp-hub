import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, emptyScenario, evaluate } from '../../tests/fixtures/published-engine.js';
import { stationX } from './network.js';

const gapStations = ['3B2', '3C2', '3D3'];
const fullSection = gapStations.flatMap(station => [1, 2].map(track => ({station, track})));
const gap = assumed => ({from:'3B2', to:'3D3', assumed, tracks:[1, 2]});
const shuttles = r => r.services.filter(s => s.kind === 'shuttle').map(s => [s.from, s.to, s.fromTrack]);
const missions = r => r.services.map(s => s.mission).filter(Boolean);

test('the P06 preset and either single crossover fault project a conditional ASP 04', () => {
  const preset = PRESETS.find(p => p.id === 'p06');
  assert.deepEqual(preset.scenario, {...emptyScenario(), failedPoints:['P06']});
  for (const failed of ['P05', 'P06']) {
    const input = {...emptyScenario(), failedPoints:[failed]};
    const r = evaluate(input);
    assert.equal(r.matches[0].plan, 4);
    assert.deepEqual(r.serviceGap, gap(true));
    assert.deepEqual(input, {...emptyScenario(), failedPoints:[failed]});
    assert.deepEqual(shuttles(r), [['3A1', '3B1', 1], ['3A1', '3B1', 2]]);
    assert.deepEqual(missions(r), [1554]);
    assert.deepEqual(r.services.find(s => s.mission === 1554).points, ['P08','P09','P07','P31','P26']);
    assert.match(r.blocked.find(b => b.title === 'DID 1533').reason, /P05\/P06/);
    assert.ok(r.checks.some(c => c.includes('assumes a service gap')));
    for (const option of r.options.filter(o => o.status === 'candidate')) {
      assert.ok(option.service.spans.every(s => s.end < stationX('3B2',s.track) || s.start > stationX('3D3',s.track)));
    }
  }
});

test('ASP 04 distinguishes point-only or partial input from all six selected station tracks', () => {
  assert.deepEqual(evaluate({plan:4}).serviceGap, gap(true));
  const endpoints = fullSection.filter(b => b.station !== '3C2');
  assert.deepEqual(evaluate({blockedTracks:endpoints}).serviceGap, gap(true));
  for (const failedPoints of [[], ['P06']]) {
    const r = evaluate({failedPoints, blockedTracks:fullSection});
    assert.deepEqual(r.serviceGap, gap(false));
    assert.equal(r.matches[0].plan, 4);
  }
  assert.deepEqual(evaluate({failedPoints:['P06'], blockedTracks:fullSection.slice(0,-1)}).serviceGap, gap(true));
});

test('P06 combinations honor independently selected keys, tracks and other point failures', () => {
  for (const family of ['ra', 'tp']) {
    const r = evaluate({failedPoints:['P06'], [family]:[1]});
    assert.equal(r.matches[0].plan, 4);
    assert.deepEqual(shuttles(r), []);
    assert.deepEqual(missions(r), [1554]);
    assert.deepEqual(r.serviceGap, gap(true));
  }
  const noPocket = evaluate({failedPoints:['P06','P09']});
  assert.deepEqual(missions(noPocket), []);
  assert.equal(shuttles(noPocket).length, 2);
  assert.match(noPocket.blocked.find(b => b.title === 'DID 1554').reason, /P09/);
  const easternPossession = evaluate({failedPoints:['P06'], ra:[17]});
  assert.deepEqual(missions(easternPossession), []);
  assert.equal(shuttles(easternPossession).length, 2);
  const oneTrack = evaluate({failedPoints:['P03','P06'], blockedTracks:[{station:'3B1',track:2}]});
  assert.deepEqual(shuttles(oneTrack), []);
  assert.deepEqual(missions(oneTrack), [1554]);
  assert.deepEqual(oneTrack.serviceGap, gap(true));
});

test('the ASP 04 overlay is confined to its published service pattern', () => {
  assert.equal(evaluate({failedPoints:['P03']}).serviceGap, undefined);
  assert.equal(evaluate({plan:1, failedPoints:['P06']}).serviceGap, undefined);
  const noPublishedService = evaluate({failedPoints:['P06','P09'], ra:[1]});
  assert.equal(noPublishedService.serviceGap, undefined);
  assert.match(noPublishedService.summary, /published route conflicts/);
  assert.ok(!missions(noPublishedService).includes(1554));
  assert.ok(noPublishedService.services.every(r => r.spans.every(s => s.start > stationX('3D3',s.track))));
});
