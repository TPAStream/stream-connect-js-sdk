import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEntryGate, valueKey } from './entryGate.ts';

// Run with `npm run test:unit` (node --test). Node strips the types.

test('fires once on entering a step, not on later re-renders', () => {
  const gate = createEntryGate();
  assert.equal(gate(null), false); // loading
  assert.equal(gate('step3'), true); // entered step 3
  // Live-validation updates and the terms overlay re-render the widget.
  assert.equal(gate('step3'), false);
  assert.equal(gate('step3'), false);
});

test('StrictMode running the effect twice still fires once', () => {
  const gate = createEntryGate();
  const fired = [gate('step5'), gate('step5')].filter(Boolean);
  assert.equal(fired.length, 1);
});

test('leaving the step and coming back fires again', () => {
  const gate = createEntryGate();
  assert.equal(gate('step3'), true);
  assert.equal(gate(null), false); // picked a carrier, now on step 4
  assert.equal(gate('step3'), true); // returned to the picker
});

test('step 4 fires again for a different carrier without leaving', () => {
  const gate = createEntryGate();
  assert.equal(gate('step4:12'), true);
  assert.equal(gate('step4:12'), false);
  assert.equal(gate('step4:31'), true);
});

// The shape SDK.tsx hands to doneStep3, minus the function.
const step3Data = (usedPayers: number[]) => ({
  usedPayers,
  dropDown: false,
  streamPayers: [
    { id: 1, name: 'Carrier A', logo_url: '' },
    { id: 2, name: 'Carrier B', logo_url: '' }
  ],
  streamEmployer: { id: 7, show_all_payers_in_easy_enroll: false }
});
const step3Key = (data: unknown) => `step3:${valueKey(data)}`;

test('same value with a new identity does not re-fire', () => {
  const gate = createEntryGate();
  const first = step3Data([1]);
  assert.equal(gate(step3Key(first)), true);
  // A background refresh replaced the user with an equal copy.
  const copy = structuredClone(first);
  assert.notEqual(copy, first);
  assert.equal(gate(step3Key(copy)), false);
  assert.equal(gate(step3Key(step3Data([1]))), false);
});

test('a changed value while on the step re-fires exactly once', () => {
  const gate = createEntryGate();
  assert.equal(gate(step3Key(step3Data([]))), true);
  // A validation finished and the refreshed user now holds carrier 1.
  assert.equal(gate(step3Key(step3Data([1]))), true);
  assert.equal(gate(step3Key(step3Data([1]))), false);
  assert.equal(gate(step3Key(structuredClone(step3Data([1])))), false);
});

test('separate gates do not share state', () => {
  const a = createEntryGate();
  const b = createEntryGate();
  assert.equal(a('x'), true);
  assert.equal(b('x'), true);
});
