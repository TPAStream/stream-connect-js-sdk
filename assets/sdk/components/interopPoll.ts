// Status polling for the popup-based Patient Access API (PAA) carrier
// connection. Kept free of React so the stop conditions can be unit
// tested with fake timers (see interopPoll.test.ts).

/** How often to ask the server whether the carrier connection finished. */
export const INTEROP_POLL_INTERVAL_MS = 5000;

/** Give up after this long. It matches the two hours the server keeps
 * an unfinished connection open (the IN_PROGRESS status the begin
 * request writes), so the poll never stops while the member could
 * still finish. */
export const INTEROP_POLL_MAX_MS = 2 * 60 * 60 * 1000;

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
  /** INTEROP_POLL_MAX_MS passed with the server still IN_PROGRESS. */
  | { kind: 'timeout' };

export interface InteropPollOptions {
  check: () => Promise<InteropStatus>;
  /** True once the popup reads as closed. */
  isClosed: () => boolean;
  /** Called exactly once, unless the poll is stopped first. */
  onDone: (outcome: InteropPollOutcome) => void;
  /** Called at most once: the popup read as closed and a check made
   * after that still said IN_PROGRESS. The poll keeps going, because
   * `closed` can read true while the member is still signing in: a
   * carrier page that sends a Cross-Origin-Opener-Policy header cuts
   * the popup off from this page, and the browser then reports it as
   * closed. */
  onClosed?: () => void;
  intervalMs?: number;
  maxMs?: number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** Start polling. Returns a stop function; after it is called, no
 * further checks start and neither callback is called. Checks never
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
  let closedReported = false;
  let timer: unknown = null;

  const finish = (outcome: InteropPollOutcome) => {
    if (stopped) return;
    stopped = true;
    opts.onDone(outcome);
  };

  const tick = () => {
    timer = null;
    if (stopped) return;
    // Read `closed` BEFORE asking the server, so a member who finished
    // on the carrier side right before closing the window gets their
    // SUCCESS, not the closed notice.
    const closedBeforeCheck = opts.isClosed();
    opts
      .check()
      .then((data) => {
        if (stopped) return;
        if (data.status !== 'IN_PROGRESS') {
          finish({ kind: 'status', data });
          return;
        }
        if (now() - startedAt >= maxMs) {
          finish({ kind: 'timeout' });
          return;
        }
        if (closedBeforeCheck && !closedReported) {
          closedReported = true;
          opts.onClosed?.();
        }
        if (!stopped) timer = setTimer(tick, intervalMs);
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
