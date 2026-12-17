import { json } from '@common/utility-types.js'
import amqp from 'amqplib'
import { configuration } from '../config/config.mjs'
import { Logger } from '../logger/logger.mjs'
import { Service } from './service.mjs'

const logger = new Logger('celery-service')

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
   * Opens one connection, named `fab-backend-send-task`, and closes it whatever happens, so tasks don't leak
   * connections on the broker. Doesn't wait for the task's Celery result: the workers store none with their
   * `rpc://` result backend, and the orchestrators report statuses and results through the API.
   *
   * The message is Celery protocol v2, field by field as celery-node 0.5.9 builds it (`asTaskV2`), so the workers
   * receive the same messages as before.
   * @param queue queue (equals Celery task name by convention).
   * @param payload Data to send, as the task's keyword arguments.
   * @param uuid SubmissionID, used as task ID.
   * @returns Promise that resolves once the broker confirmed the message, and rejects if the broker can't be reached
   * or doesn't take the message.
   */
  async sendTask(queue: string, payload: json, uuid: string): Promise<void> {
    const connection = await amqp.connect(`amqp://${this.config.amqp.host}:${this.config.amqp.port}`, {
      clientProperties: { connection_name: 'fab-backend-send-task' },
    })
    // amqplib emits 'error' on a failing connection or channel; without a listener, Node would throw it and end the
    // backend process. The awaited call that fails rejects anyway, so the listeners only log.
    connection.on('error', (error) => logger.warn(`Broker connection error while queueing task ${uuid}`, error))
    try {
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
      await channel.waitForConfirms()
      logger.debug(`Sent task ${uuid} to queue ${queue}`)
    } finally {
      // a failing close (e.g. the broker dropped the connection) must not hide the error of the publish
      await connection.close().catch((error) => logger.warn(`Could not close the connection of task ${uuid}`, error))
    }
  }

  /**
   * Checks whether connection to broker = backend is possible.
   * Opens a connection and closes it again, so repeated checks don't leak connections on the broker (#744).
   * @returns {Promise} promise that continues if backend and broker connected.
   */
  async isReady(): Promise<void> {
    const connection = await amqp.connect(`amqp://${this.config.amqp.host}:${this.config.amqp.port}`, {
      clientProperties: { connection_name: 'fab-backend-is-ready' },
    })
    await connection.close()
  }
}
