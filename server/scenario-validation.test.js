import test from 'node:test';
import assert from 'node:assert/strict';
import {validateScenario, ApiError} from './scenario-validation.js';

const marker = (extra = {}) => ({id:'train-1',from:'3A1',to:'3A2',track:1,position:0.35,...extra});

test('scenario validation preserves valid stationary markers and leaves old empty records unchanged', () => {
  const marker1 = marker(), marker2 = marker({id:'train-2',from:'3J2',to:'3K1',track:2,position:0.75});
  assert.deepEqual(validateScenario({strandedTrains:[marker1,marker2]}).strandedTrains, [marker1,marker2]);
  assert.deepEqual(validateScenario({strandedTrains:[]}), validateScenario({}));
  assert.deepEqual(validateScenario({strandedTrains:[marker({position:0}),marker({id:'end',position:1})]}).strandedTrains,
    [marker({position:0}),marker({id:'end',position:1})]);
});

test('optional Train ID validation trims text and preserves legacy marker shapes when the label is cleared', () => {
  assert.deepEqual(validateScenario({strandedTrains:[marker({trainId:'  0003aB  '})]}).strandedTrains,
    [marker({trainId:'0003aB'})]);
  for (const trainId of ['', '   ', undefined]) {
    assert.deepEqual(validateScenario({strandedTrains:[marker({trainId})]}), validateScenario({strandedTrains:[marker()]}));
  }
  for (const trainId of [null, 3, true, [], {}, 'a'.repeat(25), '\n001', '001\r', '0\t01', '0\u000001', '0\u007f01', '0\u008501', '0\u202801', '0\u202901']) {
    assert.throws(() => validateScenario({strandedTrains:[marker({trainId})]}), error =>
      error instanceof ApiError && error.status === 400 && /Train ID/.test(error.message));
  }
});

test('scenario validation rejects invalid marker records before persistence', () => {
  const invalid = error => error instanceof ApiError && error.status === 400 && error.code === 'invalid_input';
  for (const strandedTrains of [
    'train', {}, [null], [1], [[]], [marker({id:''})], [marker({id:'a'.repeat(101)})], [marker({id:'<train>'})],
    [marker({from:'3ZZ'})], [marker({from:'3A2',to:'3A1'})], [marker({to:'3B1'})], [marker({to:'3A1'})],
    [marker({track:'1'})], [marker({track:0})], [marker({track:3})], [marker({position:NaN})],
    [marker({position:Infinity})], [marker({position:-0.1})], [marker({position:1.1})], [marker({position:null})],
    [marker({position:'0.5'})], [marker({blocking:true})], [marker(),marker({position:0.8})],
    Array.from({length:51}, (_,i) => marker({id:'train-' + i})),
  ]) assert.throws(() => validateScenario({strandedTrains}), invalid);
});
