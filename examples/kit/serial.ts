// One at a time: a scene that starts again waits for the start before it, so that two starts
// asked for close together, by a slider or a button, never run into each other.

/**
 * Wraps an async function so that each call waits for the one before to end. Errors go to
 * `failed`, and the next call runs all the same.
 */
export function oneAtATime(
  run: () => Promise<void>,
  failed: (error: unknown) => void,
): () => Promise<void> {
  let last = Promise.resolve()
  return () => {
    last = last.then(run).catch(failed)
    return last
  }
}
