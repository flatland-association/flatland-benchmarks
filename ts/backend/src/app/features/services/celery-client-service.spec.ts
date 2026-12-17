import amqp from 'amqplib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../config/config.mjs'
import { Logger } from '../logger/logger.mjs'
import { CeleryService } from './celery-client-service.mjs'

Logger.setOptions({ '--log-level': 'OFF' })

const never = () => new Promise<never>(() => undefined)

/** A fake amqplib connection; `confirm` and `close` decide how the broker answers. */
function fakeConnection(confirm: () => Promise<void>, close: () => Promise<void>) {
  const channel = {
    on: vi.fn(),
    assertQueue: vi.fn(async () => ({})),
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

  it('gives up when the broker does not confirm, and drops a connection that does not close', async () => {
    // a broker that blocks publishers neither confirms nor reads the close
    const { connection } = fakeConnection(never, never)
    vi.spyOn(amqp, 'connect').mockResolvedValue(connection as unknown as amqp.Connection)

    await expect(celeryService.sendTask('queue', {}, 'uuid')).rejects.toThrowError(
      'Timeout after 50 ms queueing task uuid',
    )
    expect(connection.connection.stream.destroy).toHaveBeenCalledOnce()
  })

  it('closes the connection when publishing fails', async () => {
    const { connection } = fakeConnection(
      async () => Promise.reject(new Error('nack')),
      async () => undefined,
    )
    vi.spyOn(amqp, 'connect').mockResolvedValue(connection as unknown as amqp.Connection)

    await expect(celeryService.sendTask('queue', {}, 'uuid')).rejects.toThrowError('nack')
    expect(connection.close).toHaveBeenCalledOnce()
    expect(connection.connection.stream.destroy).not.toHaveBeenCalled()
  })
})
