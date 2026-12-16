/**
 * Educated guess about how many UUIDs fit into a request URL.
 */
export const MAX_UUIDS_PER_REQUEST = Math.floor((2000 - 128) / 37)
// 2000 is the advised maximum URL length as per several SO threads
// 128 is an arbitrary safety margin that should hold enough space for the API base
// 37 is the length of a UUID + ,

/**
 * Splits an array into chunks of given size.
 * @param source Source array.
 * @param chunkSize Elements per chunk (last chunk can be smaller).
 * @returns Chunks as array of arrays.
 */
export function splitArrayIntoChunks<T>(source: T[], chunkSize = 10): T[][] {
  // return the whole source array as one big chunk if size is "invalid"
  if (chunkSize <= 0) {
    return [[...source]]
  }
  const chunks: T[][] = []
  for (let i = 0; i < source.length; i += chunkSize) {
    chunks.push(source.slice(i, i + chunkSize))
  }
  return chunks
}

/**
 * Returns whether a benchmark's submission deadline has passed, by the same rule
 * the backend uses to reject submissions (`deadline IS NOT NULL AND NOW() > deadline`,
 * see `SubmissionController.isDeadlinePassed`). In the browser, `now` is the client's
 * clock, while the backend uses the database's: with a skewed client clock, the two can
 * disagree around the deadline (the backend decides).
 * @param deadline The benchmark's `deadline` (ISO timestamp), `null`/`undefined` if none is set.
 * @param now Reference time, defaults to the current time.
 * @returns `true` if a deadline is set and `now` is after it, `false` otherwise.
 */
export function isDeadlinePassed(deadline: string | null | undefined, now: Date = new Date()): boolean {
  if (!deadline) return false
  return now.getTime() > new Date(deadline).getTime()
}
