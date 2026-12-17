import amqp from 'amqplib'
import celery from 'celery-node'
import { Logger } from '../../src/app/features/logger/logger.mjs'
import { CeleryService } from '../../src/app/features/services/celery-client-service.mjs'
import { getRabbitMqManagementUrl, getTestConfig } from './setup.mjs'

Logger.setOptions({ '--log-level': 'OFF' })

// returns the number of open task connections, once it is 0 or after about 10 s; the management API drops closed
// connections with a short delay, so poll
async function waitForNoTaskConnections() {
  const url = `${await getRabbitMqManagementUrl()}/connections`
  const headers = { Authorization: `Basic ${Buffer.from('guest:guest').toString('base64')}` }
  let open = -1
  for (let attempt = 0; attempt < 20 && open !== 0; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 500))
    const connections = (await (await fetch(url, { headers })).json()) as {
      client_properties?: { connection_name?: string }
    }[]
    open = connections.filter((c) => c.client_properties?.connection_name === 'fab-backend-send-task').length
  }
  return open
}

describe.sequential('Celery client Service', () => {
  describe('online', () => {
    test('should queue a task for the worker', async () => {
      const testConfig = await getTestConfig()
      const worker = celery.createWorker(
        `amqp://${testConfig.amqp.host}:${testConfig.amqp.port}`,
        `amqp://${testConfig.amqp.host}:${testConfig.amqp.port}`,
        // we have have task name == queue name == benchmarkId in FAB
        'benchmarkId',
      )
      CeleryService.create(testConfig)
      const celeryService = CeleryService.getInstance()
      // the worker gets the payload as the task's keyword arguments
      const received = new Promise<unknown>((resolve) => {
        worker.register('benchmarkId', async (kwargs: unknown) => resolve(kwargs))
      })
      worker.start()
      try {
        // sendTask resolves once the broker took the task, without waiting for the worker
        await expect(celeryService.sendTask('benchmarkId', { text: 'test' }, 'submissionUUID')).resolves.toBeUndefined()
        expect(await received).toEqual({ text: 'test' })
      } finally {
        await worker.disconnect()
      }
    })

    test('should not leak broker connections', async () => {
      const testConfig = await getTestConfig()
      CeleryService.create(testConfig)
      const celeryService = CeleryService.getInstance()
      // no worker consumes this queue, so the tasks never get a result
      const queue = 'celery-client-service-spec-no-worker'
      try {
        for (let i = 0; i < 20; i++) {
          await celeryService.sendTask(queue, { text: 'test' }, `submissionUUID-${i}`)
        }
        expect(await waitForNoTaskConnections()).toBe(0)
      } finally {
        // drop the queued tasks, so reruns start empty
        const connection = await amqp.connect(`amqp://${testConfig.amqp.host}:${testConfig.amqp.port}`)
        const channel = await connection.createChannel()
        await channel.deleteQueue(queue)
        await connection.close()
      }
    }, 30000)

    test('should close the connection and keep running when the broker refuses the task', async () => {
      const testConfig = await getTestConfig()
      CeleryService.create(testConfig)
      const celeryService = CeleryService.getInstance()
      // a queue declared with other properties makes the broker close the channel (PRECONDITION_FAILED)
      const queue = 'celery-client-service-spec-other-properties'
      const connection = await amqp.connect(`amqp://${testConfig.amqp.host}:${testConfig.amqp.port}`)
      try {
        const channel = await connection.createChannel()
        await channel.assertQueue(queue, { durable: false })
        await expect(celeryService.sendTask(queue, { text: 'test' }, 'submissionUUID')).rejects.toThrowError(
          /PRECONDITION_FAILED/,
        )
        expect(await waitForNoTaskConnections()).toBe(0)
        await channel.deleteQueue(queue)
      } finally {
        await connection.close()
      }
    }, 30000)
  })
  describe('offline', () => {
    beforeAll(async () => {
      const testConfig = await getTestConfig()
      testConfig.amqp.host = 'nix.amqp.com'
      testConfig.amqp.port = 2
      CeleryService.create(testConfig)
    })

    test('should fail', async ({ expect }) => {
      const celeryService = CeleryService.getInstance()
      // sendTask fails fast when connection to broker fails
      await expect(() => celeryService.sendTask('queue', { text: 'test' }, 'submissionUUID')).rejects.toThrowError(
        /^getaddrinfo ENOTFOUND nix.amqp.com$/,
      )
    })
  })
})
