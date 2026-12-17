import { parse } from 'dotenv'
import JSON5 from 'json5'
import { X509Certificate } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { DockerComposeEnvironment, StartedDockerComposeEnvironment } from 'testcontainers'
import { defaults } from '../../src/app/features/config/defaults.mjs'
import { keycloakKeyId } from '../../src/app/features/services/auth-service.mjs'

/*
This global setup file is used to boot a Docker environment that runs in
parallel to the one used in development. To achieve that, take the dev env
and reconfigure ports and volumes, as they might conflict.
*/

const composeFilePath = '../../' // relative to ts/backend
const composeFile = 'docker-compose.yml'
const envFile = '.env'
const envTestFile = '.env.test'

const DOCKER_COMPOSE_TIMEOUT = 1 * 90 * 1000 // ms

let environment: StartedDockerComposeEnvironment

// setup function - called by vitest once for test setup
export async function setup() {
  const env = await loadEnv()

  environment = await new DockerComposeEnvironment(composeFilePath, composeFile)
    .withEnvironment(env)
    .withStartupTimeout(DOCKER_COMPOSE_TIMEOUT)
    .up()
}

// teardown function - called by vitest once for test teardown
export async function teardown() {
  await environment?.down()
}

// returns the default config with tweaks for testing
export async function getTestConfig() {
  // Tests and setup run in separate threads and there's no handy way to
  // populate the env globally, hence it has to be loaded every time the config
  // needs to be built.
  const env = await loadEnv()

  // deep copy using JSON to prevent side effects between tests
  const testConfig = JSON5.parse(JSON5.stringify(defaults))

  // adjust testConfig with ports from env
  // (the test runs outside testcontainers, so the services must connect to the
  // forwarded ports)
  testConfig.postgres.port = +env['POSTGRES_PORT']
  testConfig.amqp.port = +env['RABBITMQ_PORT']
  // TODO: keycloak: make port configurable directly
  // depends on https://github.com/flatland-association/flatland-benchmarks/issues/52
  testConfig.keycloak.url = testConfig.keycloak.url.replace('8081', env['KEYCLOAK_PORT'])
  testConfig.keycloak.signingKeys = await getTestRealmSigningKeys()

  return testConfig
}

// returns the RSA signing key of the realm the test stack imports, by kid as Keycloak derives it, in the format of
// `keycloak.signingKeys`
async function getTestRealmSigningKeys() {
  const realmFile = path.join(composeFilePath, 'docker/keycloak/flatland-realm.json')
  const realm = JSON.parse(await fs.readFile(realmFile, { encoding: 'utf8' }))
  const provider = realm.components['org.keycloak.keys.KeyProvider'].find(
    (component: { name: string }) => component.name === 'rsa-generated',
  )
  if (!provider) {
    throw new Error(`${realmFile} has no "rsa-generated" key provider to pin for the tests`)
  }
  const spki = new X509Certificate(Buffer.from(provider.config.certificate[0], 'base64')).publicKey.export({
    type: 'spki',
    format: 'der',
  })
  return { [keycloakKeyId(spki)]: spki.toString('base64') }
}

// returns the base URL of the test broker's management API
export async function getRabbitMqManagementUrl() {
  const env = await loadEnv()
  return `http://localhost:${env['RABBITMQ_MANAGEMENT_PORT']}/api`
}

/**
 * Returns the number of open broker connections named `connectionName`, once it is 0 or after about 10 s. The
 * management API drops closed connections with a short delay, so poll.
 */
export async function waitForNoBrokerConnections(connectionName: string) {
  const url = `${await getRabbitMqManagementUrl()}/connections`
  const headers = { Authorization: `Basic ${Buffer.from('guest:guest').toString('base64')}` }
  let open = -1
  for (let attempt = 0; attempt < 20 && open !== 0; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 500))
    const response = await fetch(url, { headers })
    // e.g. a wrong port or credentials: say so instead of failing on the body
    if (!response.ok) throw new Error(`Could not read ${url}: ${response.status} ${response.statusText}`)
    const connections = (await response.json()) as { client_properties?: { connection_name?: string } }[]
    open = connections.filter((c) => c.client_properties?.connection_name === connectionName).length
  }
  return open
}

// returns .env merged with .env.test
async function loadEnv() {
  // load the .env files
  const envBase = parse(await fs.readFile(path.join(composeFilePath, envFile), { encoding: 'utf8' }))
  const envTest = parse(await fs.readFile(path.join(composeFilePath, envTestFile), { encoding: 'utf8' }))
  //... and merge them
  return Object.assign(envBase, envTest)
}
