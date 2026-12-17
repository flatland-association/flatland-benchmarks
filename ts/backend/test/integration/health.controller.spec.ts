import { HealthController } from '../../src/app/features/controller/health.controller.mjs'
import { Logger } from '../../src/app/features/logger/logger.mjs'
import {
  assertApiResponse,
  ControllerTestAdapter,
  setupControllerTestEnvironment,
} from '../controller.test-adapter.mjs'
import { getTestConfig, waitForNoBrokerConnections } from './setup.mjs'

Logger.setOptions({ '--log-level': 'OFF' })

describe('Health Controller Failing controller', () => {
  let controller: ControllerTestAdapter

  test('should because of unreachable broker', async () => {
    const testConfig = await getTestConfig()
    testConfig.amqp.host = 'nix.amqp.com'
    testConfig.amqp.port = 2
    setupControllerTestEnvironment(testConfig)
    controller = new ControllerTestAdapter(HealthController, testConfig)
    const res = await controller.testGet('/health/live', {})
    expect(res.status).toBe(503)
    expect(res.body).toBeApiResponse()
  })

  test('should fail because unreachable db', async () => {
    const testConfig = await getTestConfig()
    testConfig.postgres.host = 'nix.postgres.com'
    testConfig.postgres.port = 1 // do not use 0 - would fall back to default
    setupControllerTestEnvironment(testConfig)
    controller = new ControllerTestAdapter(HealthController, testConfig)
    const res = await controller.testGet('/health/live', {})
    expect(res.status).toBe(503)
    expect(res.body).toBeApiResponse()
  })

  test('should return healthy', async () => {
    const testConfig = await getTestConfig()
    setupControllerTestEnvironment(testConfig)
    controller = new ControllerTestAdapter(HealthController, testConfig)
    const res = await controller.testGet('/health/live', {})
    assertApiResponse(res)
    expect(res.body.body).toEqual({
      status: 'UP',
      checks: [
        {
          name: 'SqlService',
          status: 'UP',
        },
        {
          name: 'CeleryService',
          status: 'UP',
        },
      ],
    })
  })

  test('should not leak broker connections', async () => {
    const testConfig = await getTestConfig()
    setupControllerTestEnvironment(testConfig)
    controller = new ControllerTestAdapter(HealthController, testConfig)
    for (let i = 0; i < 20; i++) {
      const res = await controller.testGet('/health/live', {})
      expect(res.status).toBe(200)
    }
    expect(await waitForNoBrokerConnections('fab-backend-is-ready')).toBe(0)
  }, 30000)
})
