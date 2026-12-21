import { context, trace } from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { TracerProvider } from '@opentelemetry/sdk-trace'
import ansiStyles from 'ansi-styles'
import { afterAll, beforeAll, beforeEach, describe, expect, MockInstance, test, vi } from 'vitest'
import { cliOptions } from '../config/command-line.mjs'
import { SUBMITTER_ONLY_FIELDS } from '../controller/submission-access.mjs'
import { REDACTED, REDACTED_LOG_KEYS, redactForLog } from './log-redaction.mjs'
import { Logger } from './logger.mjs'

interface TestCase {
  title: string
  options: cliOptions
  messages: unknown[]
  expects: {
    match?: RegExp
    noMatch?: RegExp
  }
}

const dummyPrimitives = [
  false,
  2,
  'test-string',
  null,
  undefined,
  { test: true },
  [3, 4],
  Symbol('test-symbol'),
  BigInt(999),
  () => {
    console.log('test-console-log')
  },
]

describe('Logger', () => {
  let stdoutMock: MockInstance
  let stdoutOutput = ''

  beforeAll(() => {
    // suppress actual output, store in memory instead
    stdoutMock = vi.spyOn(process.stdout, 'write').mockImplementation((val) => {
      stdoutOutput += val as string
      return true
    })
  })

  afterAll(() => {
    stdoutMock.mockReset()
  })

  beforeEach(() => {
    stdoutOutput = ''
  })

  // for defaults, see Logger class
  test.each([
    // --log-level - check only messages of configured level were output
    {
      title: 'should apply default level',
      options: {},
      messages: ['logged-message'],
      expects: {
        match: /INFO/, // info must be output
        noMatch: /DEBUG/, // debug must not be output
      },
    },
    {
      title: 'should apply configured --log-level',
      options: { '--log-level': 'FATAL' },
      messages: ['logged-message'],
      expects: {
        match: /FATAL/, // must be output
        noMatch: /ERROR/, // must not be output
      },
    },
    // --log-colorful - check presence of ansi-styles
    // (if colored, a "color blue" ansi escape sequence will be present)
    {
      title: 'should apply default coloring',
      options: {},
      messages: ['logged-message'],
      expects: {
        noMatch: RegExp(escape(`${ansiStyles.color.blue.open}`)),
      },
    },
    {
      title: 'should apply configured --log-colorful',
      options: { '--log-colorful': 'true' },
      messages: ['logged-message'],
      expects: {
        match: RegExp(escape(`${ansiStyles.color.blue.open}`)),
      },
    },
    // --log-stack - expect stack format '(<caller> <file>:<line>:<char>)'
    {
      title: 'should apply default stack option',
      options: {},
      messages: ['logged-message'],
      expects: {
        noMatch: /\([^\s]+ .+:\d+:\d+\)/,
      },
    },
    {
      title: 'should apply configured --log-stack option',
      options: { '--log-stack': 'true' },
      messages: ['logged-message'],
      expects: {
        match: /\([^\s]+ .+:\d+:\d+\)/,
      },
    },
    // --log-stringify - expect message to be stringified json
    {
      title: 'should apply default stringify option',
      options: {},
      // pass a primitive and a non-primitive for the stringification test
      messages: ['logged-message', { test: true }],
      expects: {
        // string single quoted, object properties unquoted
        match: /'logged-message'.*\{ test:/,
      },
    },
    {
      title: 'should apply configured --log-stringify option',
      options: { '--log-stringify': 'true' },
      // pass a primitive and a non-primitive for the stringification test
      messages: ['logged-message', { test: true }],
      expects: {
        // string double quoted, object properties quoted
        match: /"logged-message".*"test"/,
      },
    },
    // preserve all data types
    {
      title: 'should preserve meaningful info for all data types',
      options: { '--log-stringify': 'false' },
      messages: dummyPrimitives,
      expects: {
        match:
          /false,\s*2,\s*'test-string',\s*null,\s*undefined,\s*{ test: true },\s*\[ 3, 4 \],\s*Symbol\(test-symbol\),\s*999n,\s*.*test-console-log/,
      },
    },
    {
      title: 'should preserve meaningful info for all data types with --log-stringify option',
      options: { '--log-stringify': 'true' },
      messages: dummyPrimitives,
      expects: {
        match:
          /false,2,"test-string",null,"null\(undefined\)",{"test":true},\[3,4\],"Symbol\(test-symbol\)","BigInt\(999\)",.*test-console-log/,
      },
    },
    // preserve messages of type Error
    {
      title: 'should preserve Error',
      options: { '--log-stringify': 'false' },
      messages: [new Error('test-error')],
      expects: {
        match: /Error: test-error/,
      },
    },
    {
      title: 'should preserve Error with --log-stringify option',
      options: { '--log-stringify': 'true' },
      messages: [new Error('test-error')],
      expects: {
        match: /"Error: test-error/,
      },
    },
  ] satisfies TestCase[])('$title', (testCase: TestCase) => {
    Logger.setOptions(testCase.options)
    const logger = new Logger('logger-unit-test')

    // (it's passed always, but only checked in the stringify cases)
    logger.trace(...testCase.messages)
    logger.debug(...testCase.messages)
    logger.info(...testCase.messages)
    logger.warn(...testCase.messages)
    logger.error(...testCase.messages)
    logger.fatal(...testCase.messages)
    if (testCase.expects?.match) {
      expect(stdoutOutput).toMatch(testCase.expects.match)
    }
    if (testCase.expects?.noMatch) {
      expect(stdoutOutput).not.toMatch(testCase.expects.noMatch)
    }
  })
})

describe('Logger trace fields', () => {
  let stdoutMock: MockInstance
  let stdoutOutput = ''

  beforeAll(() => {
    stdoutMock = vi.spyOn(process.stdout, 'write').mockImplementation((val) => {
      stdoutOutput += val as string
      return true
    })
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
    trace.setGlobalTracerProvider(new TracerProvider())
  })

  afterAll(() => {
    stdoutMock.mockReset()
    trace.disable()
    context.disable()
  })

  beforeEach(() => {
    stdoutOutput = ''
    Logger.setOptions({})
  })

  test('should add the active span IDs after the category', () => {
    trace.getTracer('test').startActiveSpan('request', (span) => {
      new Logger('logger-unit-test').info('logged-message')
      const { traceId, spanId } = span.spanContext()
      expect(stdoutOutput).toContain(`[logger-unit-test] trace_id=${traceId} span_id=${spanId}: [ 'logged-message' ]`)
      span.end()
    })
  })

  test('should leave the line as before outside a span', () => {
    new Logger('logger-unit-test').info('logged-message')
    expect(stdoutOutput).toContain("[logger-unit-test]: [ 'logged-message' ]")
  })
})

describe('Logger redaction', () => {
  let stdoutMock: MockInstance
  let stdoutOutput = ''

  beforeAll(() => {
    stdoutMock = vi.spyOn(process.stdout, 'write').mockImplementation((val) => {
      stdoutOutput += val as string
      return true
    })
  })

  afterAll(() => {
    stdoutMock.mockReset()
  })

  beforeEach(() => {
    stdoutOutput = ''
  })

  /** An error as postgres.js builds it with `debug: true`: the statement and its parameters enumerable. */
  function postgresDebugError() {
    const error = new Error('duplicate key value violates unique constraint')
    Object.defineProperties(error, {
      query: { value: 'INSERT INTO submissions (submission_data_url) VALUES ($1)', enumerable: true },
      parameters: { value: ['https://user:secret-in-url@registry.example/image'], enumerable: true },
      args: { value: ['https://user:secret-in-url@registry.example/image'], enumerable: true },
    })
    return error
  }

  const submission = {
    id: 'submission-id',
    submission_data_url: 'https://user:secret-in-url@registry.example/image',
    code_repository: 'https://token-in-url@git.example/repo',
    nested: [{ Password: 'secret-password', client_secret: 'secret-client' }],
  }

  test.each([{ '--log-stringify': 'false' }, { '--log-stringify': 'true' }] satisfies cliOptions[])(
    'should redact credentials and submitters data at every level, %o',
    (options: cliOptions) => {
      Logger.setOptions({ ...options, '--log-level': 'ALL' })
      const logger = new Logger('logger-unit-test')

      logger.trace('body', submission)
      logger.debug('body', [submission])
      logger.error('PostgresError', postgresDebugError())

      expect(stdoutOutput).not.toMatch(/secret-/)
      expect(stdoutOutput).toMatch(/submission-id/)
      expect(stdoutOutput).toMatch(/\[redacted\]/)
      expect(stdoutOutput).toMatch(/duplicate key value violates unique constraint/)
    },
  )

  test("should keep an error's statement, class and stack, but not its parameters", () => {
    const error = postgresDebugError()

    const redacted = redactForLog(error) as Error & Record<string, unknown>

    expect(redacted).toBeInstanceOf(Error)
    expect(redacted.message).toBe(error.message)
    expect(redacted.stack).toBe(error.stack)
    expect(redacted['query']).toBe('INSERT INTO submissions (submission_data_url) VALUES ($1)')
    expect(redacted).not.toHaveProperty('parameters')
    expect(redacted).not.toHaveProperty('args')
  })

  test('should not change the logged message', () => {
    const message = structuredClone(submission)
    const error = postgresDebugError()

    redactForLog(message)
    redactForLog(error)

    expect(message).toEqual(submission)
    expect(error).toHaveProperty('parameters')
  })

  test('should cope with cycles and keep non-plain objects', () => {
    const cyclic: Record<string, unknown> = { token: 'secret-token' }
    cyclic['self'] = cyclic
    const date = new Date(0)

    const redacted = redactForLog({ cyclic, date }) as { cyclic: Record<string, unknown>; date: Date }

    expect(redacted.cyclic['token']).toBe(REDACTED)
    expect(redacted.cyclic['self']).toBe(redacted.cyclic)
    expect(redacted.date).toBe(date)
  })

  test('should redact every field that only the submitter and admins may read', () => {
    for (const field of SUBMITTER_ONLY_FIELDS) {
      expect(REDACTED_LOG_KEYS).toContain(field)
    }
  })
})

// escapes the square bracket for use in RegExp
function escape(string: string) {
  return string.replace('[', '\\[')
}
