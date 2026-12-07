// Status polling for the popup-based Patient Access API (PAA) carrier
// connection. Kept free of React so the stop conditions can be unit
// tested with fake timers (see interopPoll.test.ts).

/** How often to ask the server whether the carrier connection finished. */
export const INTEROP_POLL_INTERVAL_MS = 5000;

/** Give up after this long, even if the popup is still open. A member
 * who walked away from the carrier sign-in should get a usable button
 * back instead of a spinner that never ends. */
export const INTEROP_POLL_MAX_MS = 10 * 60 * 1000;

export interface InteropStatus {
  status: string;
  ph_id?: number;
  error?: string;
}

export type InteropPollOutcome =
  /** The server reported anything other than IN_PROGRESS. */
  | { kind: 'status'; data: InteropStatus }
  /** The status request itself failed. */
  | { kind: 'error'; error: unknown }
  /** The popup was closed, and a check made after it closed still
   * said IN_PROGRESS. */
  | { kind: 'closed' }
  /** INTEROP_POLL_MAX_MS passed with the server still IN_PROGRESS. */
  | { kind: 'timeout' };

export interface InteropPollOptions {
  check: () => Promise<InteropStatus>;
  /** True once the member has closed the carrier popup. */
  isClosed: () => boolean;
  /** Called exactly once, unless the poll is stopped first. */
  onDone: (outcome: InteropPollOutcome) => void;
  intervalMs?: number;
  maxMs?: number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** Start polling. Returns a stop function; after it is called, no
 * further checks start and `onDone` is never called. Checks never
 * overlap: the next one is scheduled only after the previous answer. */
export const startInteropPoll = (opts: InteropPollOptions): (() => void) => {
  const intervalMs = opts.intervalMs ?? INTEROP_POLL_INTERVAL_MS;
  const maxMs = opts.maxMs ?? INTEROP_POLL_MAX_MS;
  const now = opts.now ?? Date.now;
  const setTimer =
    opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer =
    opts.clearTimer ??
    ((handle: unknown) =>
      clearTimeout(handle as ReturnType<typeof setTimeout>));

  const startedAt = now();
  let stopped = false;
  let timer: unknown = null;

  const finish = (outcome: InteropPollOutcome) => {
    if (stopped) return;
    stopped = true;
    opts.onDone(outcome);
  };

  const tick = () => {
    timer = null;
    if (stopped) return;
    // Read `closed` BEFORE asking the server, so the check below is
    // the final one made after the popup closed. The member may have
    // finished on the carrier side right before closing the window.
    const closedBeforeCheck = opts.isClosed();
    opts
      .check()
      .then((data) => {
        if (stopped) return;
        if (data.status !== 'IN_PROGRESS') {
          finish({ kind: 'status', data });
        } else if (closedBeforeCheck) {
          finish({ kind: 'closed' });
        } else if (now() - startedAt >= maxMs) {
          finish({ kind: 'timeout' });
        } else {
          timer = setTimer(tick, intervalMs);
        }
      })
      .catch((error: unknown) => finish({ kind: 'error', error }));
  };

  timer = setTimer(tick, intervalMs);

  return () => {
    stopped = true;
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
};
