import { json } from '@common/utility-types.js'
import amqp from 'amqplib'
import { Socket } from 'node:net'
import { configuration } from '../config/config.mjs'
import { Logger } from '../logger/logger.mjs'
import { Service } from './service.mjs'

const logger = new Logger('celery-service')

/**
 * The broker may have taken the task, but didn't confirm it: the confirm timed out or the connection dropped after
 * publishing. The worker may still run the task.
 */
export class TaskNotConfirmedError extends Error {}

/**
 * Service class providing common Celery client functionality.
 */
export class CeleryService extends Service {
  constructor(config: configuration) {
    super(config)
  }

  /**
   * Queues an evaluation task for the Celery workers and returns once the broker has taken it.
   *
   * Opens one connection, named `fab-backend-send-task`, and closes it whatever happens (or drops it, when queueing
   * failed or closing doesn't finish), so tasks don't leak connections on the broker. Doesn't wait for the task's Celery result: the workers store none with their
   * `rpc://` result backend, and the orchestrators report statuses and results through the API.
   *
   * The message is Celery protocol v2, field by field as celery-node 0.5.9 builds it (`asTaskV2`), so the workers
   * receive the same messages as before.
   * @param queue queue (equals Celery task name by convention).
   * @param payload Data to send, as the task's keyword arguments.
   * @param uuid SubmissionID, used as task ID.
   * @returns Promise that resolves once the broker confirmed the message, and rejects if the broker can't be reached
   * or doesn't take the message; rejects with a {@link TaskNotConfirmedError} if it may have taken it.
   */
  async sendTask(queue: string, payload: json, uuid: string): Promise<void> {
    // one deadline for connecting, queueing and closing, so the request answers within about `taskTimeoutMs`
    const deadline = Date.now() + this.taskTimeoutMs
    const remaining = () => Math.max(deadline - Date.now(), 0)
    // e.g. when the broker's host drops packets
    const connection = await this.connect('fab-backend-send-task', this.taskTimeoutMs)
    // amqplib emits 'error' on a failing connection or channel; without a listener, Node would throw it and end the
    // backend process. The awaited call that fails rejects anyway, so the listeners only log.
    connection.on('error', (error) => logger.warn(`Broker connection error while queueing task ${uuid}`, error))
    // amqplib has no public way to drop a connection without the closing handshake
    const drop = () => (connection as unknown as { connection: { stream: Socket } }).connection.stream.destroy()
    const state = { published: false }
    // a broker that blocks publishers (memory or disk alarm) never confirms
    await withTimeout(
      this.publishTask(connection, queue, payload, uuid, state),
      remaining(),
      `queueing task ${uuid}`,
    ).catch((error) => {
      // a broker that failed the task may not answer a close either: drop the connection at once
      drop()
      // once published, only a nack says that the broker didn't take the task; a timeout or a dropped connection
      // leaves it open (amqplib rejects a nack with 'message nacked', a closed channel with 'channel closed')
      if (state.published && !(error instanceof Error && error.message === 'message nacked')) {
        throw new TaskNotConfirmedError(`The broker didn't confirm task ${uuid}: ${error}`)
      }
      throw error
    })
    logger.debug(`Sent task ${uuid} to queue ${queue}`)
    // the task is queued: a close that fails or doesn't finish in time only drops the connection (with at least a
    // tenth of the timeout, so a publish confirmed just before the deadline still closes cleanly)
    await withTimeout(
      connection.close(),
      Math.max(remaining(), this.taskTimeoutMs / 10),
      `closing the connection of task ${uuid}`,
    ).catch((error) => {
      logger.warn(`Could not close the connection of task ${uuid}`, error)
      drop()
    })
  }

  /**
   * How long `sendTask` may take for connecting, queueing a task and closing together, before it gives up; also
   * bounds connecting in `isReady`.
   */
  taskTimeoutMs = 10_000

  /** Publishes the task message on a confirm channel and waits for the broker's confirm. */
  private async publishTask(
    connection: amqp.Connection,
    queue: string,
    payload: json,
    uuid: string,
    state: { published: boolean },
  ) {
    const channel = await connection.createConfirmChannel()
    channel.on('error', (error) => logger.warn(`Broker channel error while queueing task ${uuid}`, error))
    await channel.assertQueue(queue, { durable: true, autoDelete: false })
    logger.debug(`Sending task ${uuid} to queue ${queue}`)
    // body: [args, kwargs, embed]
    channel.publish('', queue, Buffer.from(JSON.stringify([[], payload, {}])), {
      contentType: 'application/json',
      contentEncoding: 'utf-8',
      deliveryMode: 2,
      correlationId: uuid,
      // no reply_to: the workers' rpc:// result backend then stores no result
      replyTo: '',
      headers: { lang: 'js', task: queue, id: uuid },
    })
    state.published = true
    await channel.waitForConfirms()
  }

  /**
   * Checks whether connection to broker = backend is possible.
   * Opens a connection and closes it again, so repeated checks don't leak connections on the broker (#744).
   * @returns {Promise} promise that continues if backend and broker connected.
   */
  async isReady(): Promise<void> {
    // with a timeout, so the health check answers when the broker's host drops packets
    const connection = await this.connect('fab-backend-is-ready', this.taskTimeoutMs)
    await connection.close()
  }

  /** Opens a connection to the broker, named so the broker's management UI tells the backend's connections apart. */
  private connect(name: string, timeout: number) {
    return amqp.connect(`amqp://${this.config.amqp.host}:${this.config.amqp.port}`, {
      // bounds connecting and the handshake
      timeout,
      clientProperties: { connection_name: name },
    })
  }
}

/** Rejects when the promise doesn't settle within `ms`, naming `what` in the error. */
async function withTimeout<T>(promise: PromiseLike<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout after ${ms} ms ${what}`)), ms)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}
