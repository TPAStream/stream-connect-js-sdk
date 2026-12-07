import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  INTEROP_POLL_INTERVAL_MS,
  INTEROP_POLL_MAX_MS,
  type InteropPollOutcome,
  type InteropStatus,
  startInteropPoll
} from './interopPoll.ts';

// Run with `npm run test:unit` (node --test). Node strips the types.
//
// A hand-rolled clock: `advance` fires due timers in order and lets
// the poll's promise callbacks run between them.

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

const harness = (opts: {
  replies: (InteropStatus | Error)[];
  closedAfterMs?: number;
}) => {
  let clock = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const outcomes: InteropPollOutcome[] = [];
  let checks = 0;
  let closedCalls = 0;
  const replies = [...opts.replies];

  const stop = startInteropPoll({
    check: () => {
      checks += 1;
      const reply = replies.length > 1 ? replies.shift()! : replies[0]!;
      return reply instanceof Error
        ? Promise.reject(reply)
        : Promise.resolve(reply);
    },
    isClosed: () =>
      opts.closedAfterMs !== undefined && clock >= opts.closedAfterMs,
    onDone: (outcome) => outcomes.push(outcome),
    onClosed: () => {
      closedCalls += 1;
    },
    now: () => clock,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: clock + ms, fn });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id as number);
    }
  });

  const advance = async (ms: number) => {
    const until = clock + ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, t]) => t.at <= until)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      clock = due[1].at;
      due[1].fn();
      await flush();
    }
    clock = until;
  };

  return {
    stop,
    advance,
    outcomes,
    get checks() {
      return checks;
    },
    get closedCalls() {
      return closedCalls;
    },
    get pendingTimers() {
      return timers.size;
    }
  };
};

const inProgress: InteropStatus = { status: 'IN_PROGRESS' };

test('keeps polling while the popup is open and the server is working', async () => {
  const h = harness({ replies: [inProgress] });
  await h.advance(INTEROP_POLL_INTERVAL_MS * 3);
  assert.equal(h.checks, 3);
  assert.deepEqual(h.outcomes, []);
  assert.equal(h.pendingTimers, 1);
  h.stop();
});

test('reports a SUCCESS and stops', async () => {
  const h = harness({
    replies: [inProgress, { status: 'SUCCESS', ph_id: 9 }]
  });
  await h.advance(INTEROP_POLL_INTERVAL_MS * 5);
  assert.equal(h.checks, 2);
  assert.deepEqual(h.outcomes, [
    { kind: 'status', data: { status: 'SUCCESS', ph_id: 9 } }
  ]);
  assert.equal(h.pendingTimers, 0);
});

test('a popup that reads as closed is reported once and the poll keeps going', async () => {
  const h = harness({ replies: [inProgress], closedAfterMs: 7000 });
  await h.advance(INTEROP_POLL_INTERVAL_MS * 10);
  // 5s: open, IN_PROGRESS. From 10s: closed, still IN_PROGRESS.
  assert.equal(h.checks, 10);
  assert.equal(h.closedCalls, 1);
  assert.deepEqual(h.outcomes, []);
  assert.equal(h.pendingTimers, 1);
  h.stop();
});

test('a SUCCESS after the popup reads as closed still connects', async () => {
  // A carrier page with a Cross-Origin-Opener-Policy header makes the
  // popup read as closed while the member is still signing in.
  const h = harness({
    replies: [
      inProgress,
      inProgress,
      inProgress,
      { status: 'SUCCESS', ph_id: 5 }
    ],
    closedAfterMs: 1000
  });
  await h.advance(INTEROP_POLL_INTERVAL_MS * 10);
  assert.equal(h.closedCalls, 1);
  assert.deepEqual(h.outcomes, [
    { kind: 'status', data: { status: 'SUCCESS', ph_id: 5 } }
  ]);
  assert.equal(h.pendingTimers, 0);
});

test('a check after closing that returns SUCCESS does not report closed', async () => {
  // The member finished on the carrier side, then closed the window.
  const h = harness({
    replies: [inProgress, { status: 'SUCCESS', ph_id: 4 }],
    closedAfterMs: 7000
  });
  await h.advance(INTEROP_POLL_INTERVAL_MS * 10);
  assert.equal(h.closedCalls, 0);
  assert.deepEqual(h.outcomes, [
    { kind: 'status', data: { status: 'SUCCESS', ph_id: 4 } }
  ]);
});

test('keeps polling for as long as the server keeps the connection open', () => {
  // The begin request writes IN_PROGRESS with a two-hour lifetime.
  assert.equal(INTEROP_POLL_MAX_MS, 2 * 60 * 60 * 1000);
});

for (const closedAfterMs of [undefined, 7000]) {
  test(`gives up after the time cap (popup ${closedAfterMs ? 'closed' : 'open'})`, async () => {
    const h = harness({ replies: [inProgress], closedAfterMs });
    await h.advance(INTEROP_POLL_MAX_MS + INTEROP_POLL_INTERVAL_MS * 5);
    assert.deepEqual(h.outcomes, [{ kind: 'timeout' }]);
    assert.equal(h.checks, INTEROP_POLL_MAX_MS / INTEROP_POLL_INTERVAL_MS);
    assert.equal(h.pendingTimers, 0);
  });
}

test('a failed status request stops the poll as an error', async () => {
  const boom = new Error('network');
  const h = harness({ replies: [inProgress, boom] });
  await h.advance(INTEROP_POLL_INTERVAL_MS * 5);
  assert.equal(h.checks, 2);
  assert.deepEqual(h.outcomes, [{ kind: 'error', error: boom }]);
  assert.equal(h.pendingTimers, 0);
});

test('stop() cancels the timer and drops an answer already in flight', async () => {
  let resolve: (v: InteropStatus) => void = () => {};
  const outcomes: InteropPollOutcome[] = [];
  const timers: (() => void)[] = [];
  const stop = startInteropPoll({
    check: () =>
      new Promise<InteropStatus>((r) => {
        resolve = r;
      }),
    isClosed: () => false,
    onDone: (o) => outcomes.push(o),
    setTimer: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimer: () => {}
  });
  timers[0]!();
  stop();
  resolve({ status: 'SUCCESS', ph_id: 1 });
  await flush();
  assert.deepEqual(outcomes, []);
  assert.equal(timers.length, 1);
});

test('stop() before the first tick clears the pending timer', () => {
  const cleared: unknown[] = [];
  const stop = startInteropPoll({
    check: () => Promise.resolve(inProgress),
    isClosed: () => false,
    onDone: () => assert.fail('onDone must not be called'),
    setTimer: () => 'handle-1',
    clearTimer: (h) => cleared.push(h)
  });
  stop();
  assert.deepEqual(cleared, ['handle-1']);
});
