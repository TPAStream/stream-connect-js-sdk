/**
 * Decides when a once-per-step callback (doneStep3, doneStep4, the
 * headless doneEasyEnroll) should fire. Call it with the current entry
 * key from an effect: a string while the member is on the step (for
 * step 4 the key names the carrier), null while they are not.
 *
 * It returns true the first time it sees a key, false for the same key
 * again (a re-render, or React StrictMode running the effect twice),
 * and true again for a different key. A null key resets it, so leaving
 * the step and coming back fires again.
 */
/**
 * A key that changes only when the value changes, never when only the
 * object identity changes (a refetch that returned the same data).
 * Append it to an entry key to re-fire a callback, while the member
 * stays on the step, exactly when the data it hands over changed.
 * The inputs are plain JSON from the API, so JSON text is a faithful
 * by-value comparison.
 */
export const valueKey = (value: unknown): string => JSON.stringify(value);

export const createEntryGate = () => {
  let current: string | null = null;
  return (key: string | null): boolean => {
    if (key === current) return false;
    current = key;
    return key !== null;
  };
};
