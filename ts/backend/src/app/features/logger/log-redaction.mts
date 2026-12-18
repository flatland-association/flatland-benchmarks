/**
 * What the logger leaves out of every message, so no log level shows credentials or submitters' data.
 */

/** Printed instead of a redacted value. */
export const REDACTED = '[redacted]'

/**
 * Keys whose values never go into the log, compared in lower case at any depth of a logged object or error:
 * - the submission fields only the submitter and admins may read (`SUBMITTER_ONLY_FIELDS` in
 *   `submission-access.mts`, kept in step by `logger.spec.ts`); a submission data URL or code repository may carry
 *   credentials;
 * - generic names of credentials.
 */
export const REDACTED_LOG_KEYS: ReadonlySet<string> = new Set([
  'submission_data_url',
  'code_repository',
  'submitted_by',
  'submitted_by_username',
  'scenario_ids',
  'password',
  'secret',
  'client_secret',
  'token',
  'access_token',
  'refresh_token',
  'authorization',
])

/**
 * Properties left out of logged errors: postgres.js adds a failed statement's `parameters` and `args` to its errors
 * when `SqlService` runs it with `debug: true`. The statement itself (`query`) stays.
 */
const OMITTED_ERROR_KEYS: ReadonlySet<string> = new Set(['parameters', 'args'])

/** Deeper levels are cut off, so a cut-off level can't show a redacted key either. */
const MAX_DEPTH = 10

/**
 * Returns a copy of a log message without the values of {@link REDACTED_LOG_KEYS} and an error's
 * {@link OMITTED_ERROR_KEYS}. Copies plain objects, arrays and errors (keeping an error's class, message and stack);
 * returns everything else as it is. Never changes the message itself.
 */
export function redactForLog(message: unknown): unknown {
  return redact(message, 0, new WeakMap())
}

function redact(value: unknown, depth: number, seen: WeakMap<object, unknown>): unknown {
  if (value === null || typeof value !== 'object') return value
  if (seen.has(value)) return seen.get(value)
  if (depth > MAX_DEPTH) return '[too deep]'

  if (Array.isArray(value)) {
    const copy: unknown[] = []
    seen.set(value, copy)
    for (const item of value) copy.push(redact(item, depth + 1, seen))
    return copy
  }

  const isError = value instanceof Error
  const prototype = Object.getPrototypeOf(value)
  if (!isError && prototype !== Object.prototype && prototype !== null) return value

  // own property descriptors keep an error's non-enumerable message and stack non-enumerable
  const copy = Object.create(prototype)
  seen.set(value, copy)
  const descriptors = Object.getOwnPropertyDescriptors(value)
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (isError && OMITTED_ERROR_KEYS.has(key)) {
      delete descriptors[key]
    } else if (REDACTED_LOG_KEYS.has(key.toLowerCase())) {
      descriptors[key] = { value: REDACTED, writable: true, enumerable: descriptor.enumerable, configurable: true }
    } else if ('value' in descriptor) {
      descriptor.value = redact(descriptor.value, depth + 1, seen)
    } else {
      // an accessor, e.g. V8's `stack` of an error, which only works on the original: copy the value it returns
      const read = (value as Record<string, unknown>)[key]
      descriptors[key] = {
        value: redact(read, depth + 1, seen),
        writable: true,
        enumerable: descriptor.enumerable,
        configurable: true,
      }
    }
  }
  Object.defineProperties(copy, descriptors)
  return copy
}
