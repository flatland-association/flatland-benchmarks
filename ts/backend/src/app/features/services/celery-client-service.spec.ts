import amqp from 'amqplib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../config/config.mjs'
import { Logger } from '../logger/logger.mjs'
import { CeleryService, TaskNotConfirmedError } from './celery-client-service.mjs'

Logger.setOptions({ '--log-level': 'OFF' })

const never = () => new Promise<never>(() => undefined)

/** A fake amqplib connection; `confirm`, `close` and `assertQueue` decide how the broker answers. */
function fakeConnection(
  confirm: () => Promise<void>,
  close: () => Promise<void>,
  assertQueue: () => Promise<object> = async () => ({}),
) {
  const channel = {
    on: vi.fn(),
    assertQueue: vi.fn(assertQueue),
    publish: vi.fn(() => true),
    waitForConfirms: vi.fn(confirm),
  }
  const connection = {
    on: vi.fn(),
    createConfirmChannel: vi.fn(async () => channel),
    close: vi.fn(close),
    connection: { stream: { destroy: vi.fn() } },
  }
  return { connection, channel }
}

describe('Celery client Service', () => {
  let celeryService: CeleryService

  beforeEach(() => {
    CeleryService.create(loadConfig())
    celeryService = CeleryService.getInstance()
    celeryService.taskTimeoutMs = 50
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('publishes the Celery protocol v2 message and closes the connection', async () => {
    const { connection, channel } = fakeConnection(
      async () => undefined,
      async () => undefined,
    )
    const connect = vi.spyOn(amqp, 'connect').mockResolvedValue(connection as unknown as amqp.Connection)

    await expect(celeryService.sendTask('queue', { tests: ['t'] }, 'uuid')).resolves.toBeUndefined()

    expect(connect).toHaveBeenCalledWith(expect.any(String), {
      timeout: 50,
      clientProperties: { connection_name: 'fab-backend-send-task' },
    })
    expect(channel.assertQueue).toHaveBeenCalledWith('queue', { durable: true, autoDelete: false })
    expect(channel.publish).toHaveBeenCalledWith('', 'queue', Buffer.from('[[],{"tests":["t"]},{}]'), {
      contentType: 'application/json',
      contentEncoding: 'utf-8',
      deliveryMode: 2,
      correlationId: 'uuid',
      replyTo: '',
      headers: { lang: 'js', task: 'queue', id: 'uuid' },
    })
    expect(connection.close).toHaveBeenCalledOnce()
    expect(connection.connection.stream.destroy).not.toHaveBeenCalled()
  })

  it('gives up when the broker does not confirm, and drops the connection', async () => {
    // a broker that blocks publishers neither confirms nor reads the close
    const { connection } = fakeConnection(never, never)
    vi.spyOn(amqp, 'connect').mockResolvedValue(connection as unknown as amqp.Connection)

    const result = celeryService.sendTask('queue', {}, 'uuid')
    // the broker may have taken the task
    await expect(result).rejects.toThrowError(TaskNotConfirmedError)
    await expect(result).rejects.toThrowError(/Timeout after \d+ ms queueing task uuid/)
    // a blocked broker doesn't read a close either
    expect(connection.close).not.toHaveBeenCalled()
    expect(connection.connection.stream.destroy).toHaveBeenCalledOnce()
  })

  it('drops the connection when it does not close after the task was queued', async () => {
    const { connection } = fakeConnection(async () => undefined, never)
    vi.spyOn(amqp, 'connect').mockResolvedValue(connection as unknown as amqp.Connection)

    await expect(celeryService.sendTask('queue', {}, 'uuid')).resolves.toBeUndefined()
    expect(connection.close).toHaveBeenCalledOnce()
    expect(connection.connection.stream.destroy).toHaveBeenCalledOnce()
  })

  it('may have queued the task when the channel closes before the confirm', async () => {
    const { connection } = fakeConnection(
      async () => Promise.reject(new Error('channel closed')),
      async () => undefined,
    )
    vi.spyOn(amqp, 'connect').mockResolvedValue(connection as unknown as amqp.Connection)

    await expect(celeryService.sendTask('queue', {}, 'uuid')).rejects.toThrowError(TaskNotConfirmedError)
  })

  it('has not queued the task when it times out before publishing', async () => {
    const { connection, channel } = fakeConnection(
      async () => undefined,
      async () => undefined,
      never,
    )
    vi.spyOn(amqp, 'connect').mockResolvedValue(connection as unknown as amqp.Connection)

    const result = celeryService.sendTask('queue', {}, 'uuid')
    await expect(result).rejects.toThrowError(/^Timeout after \d+ ms queueing task uuid$/)
    await expect(result).rejects.not.toThrowError(TaskNotConfirmedError)
    expect(channel.publish).not.toHaveBeenCalled()
  })

  it('drops the connection when the broker refuses the task', async () => {
    const { connection } = fakeConnection(
      async () => Promise.reject(new Error('message nacked')),
      async () => undefined,
    )
    vi.spyOn(amqp, 'connect').mockResolvedValue(connection as unknown as amqp.Connection)

    const result = celeryService.sendTask('queue', {}, 'uuid')
    await expect(result).rejects.toThrowError('message nacked')
    await expect(result).rejects.not.toThrowError(TaskNotConfirmedError)
    expect(connection.close).not.toHaveBeenCalled()
    expect(connection.connection.stream.destroy).toHaveBeenCalledOnce()
  })

  it('connects the health check with the timeout', async () => {
    const { connection } = fakeConnection(
      async () => undefined,
      async () => undefined,
    )
    const connect = vi.spyOn(amqp, 'connect').mockResolvedValue(connection as unknown as amqp.Connection)

    await celeryService.isReady()

    expect(connect).toHaveBeenCalledWith(expect.any(String), {
      timeout: 50,
      clientProperties: { connection_name: 'fab-backend-is-ready' },
    })
    expect(connection.close).toHaveBeenCalledOnce()
  })
})
