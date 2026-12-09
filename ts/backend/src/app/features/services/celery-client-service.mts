import { json } from '@common/utility-types.js'
import amqp from 'amqplib'
import celery from 'celery-node'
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
   * Sends data to Celery. https://github.com/actumn/celery.node/blob/5a1a412955ae757cf0bd36015a15f5b7d18c69eb/src/app/client.ts#L135
   * @param queue queue (equals Celery task name by convention).
   * @param payload Data to send.
   * @param uuid SubmissionID
   * @returns Promise of task result if connection to broker = backend can be established.
   */
  async sendTask(queue: string, payload: json, uuid: string) {
    // fail fast if not connected
    await this.isReady()
    const client = celery.createClient(
      `amqp://${this.config.amqp.host}:${this.config.amqp.port}`,
      `amqp://${this.config.amqp.host}:${this.config.amqp.port}`,
      // queue
      queue,
    )
    logger.debug(
      `Sending payload ${payload} to amqp://${this.config.amqp.host}:${this.config.amqp.port} via queue ${queue}`,
    )
    const result = client.sendTask(
      queue, // taskName: string,
      [], // args?: Array<any>,
      payload as object, // kwargs?: object,
      uuid, //     taskId?: string
    )
    logger.debug(`Sent task to amqp://${this.config.amqp.host}:${this.config.amqp.port} via queue ${queue}`)
    // return promise
    return result.get().then((data) => {
      logger.debug(`Received result from queue: ${data}`)
      client.disconnect()
      return data
    })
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
