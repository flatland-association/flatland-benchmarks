import { AuthRole } from '@common/interfaces'
import type { Request } from 'express'
import jwt, { JwtPayload } from 'jsonwebtoken'
import { JwksClient, SigningKey } from 'jwks-rsa'
import { generateKeyPairSync } from 'node:crypto'
import { createServer, Server } from 'node:http'
import { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { configuration } from '../config/config.mjs'
import { defaults } from '../config/defaults.mjs'
import { Logger } from '../logger/logger.mjs'
import { AuthService } from './auth-service.mjs'

describe('Auth Service', () => {
  // using a string as secret results in symmetric algorithm being used, i.e.
  // the same secret can be used for signing and verifying, which is ideal for
  // this test as it simplifies the signing/verifying process but still allows
  // to test against forged tokens  by using another secret.
  const testSecret = 'secret'
  const testJwtPayload = {
    aud: 'test-audience',
    data: 'test',
  }

  const getToken = (options?: {
    lifetime?: number
    secret?: string
    payloadOverrides?: Partial<typeof testJwtPayload>
  }) => {
    // create a jwt with test payload, extended with expiration date, and sign
    // it with provided or testing secret
    return jwt.sign(
      {
        exp: Math.floor(Date.now() / 1000) + (options?.lifetime ?? 60),
        ...testJwtPayload,
        ...options?.payloadOverrides,
      },
      options?.secret ?? testSecret,
    )
  }

  beforeAll(async () => {
    const testConfig = Object.assign({}, defaults)
    // redirect to unreachable url
    testConfig.keycloak.url = '0.0.0.0:1'
    // make sure aud claim matches test
    testConfig.keycloak.audience = testJwtPayload.aud
    // fail faster
    testConfig.keycloak.timeout = 1000
    AuthService.create(testConfig)
  })

  test.each([
    {
      should: 'should reject missing token',
      mockStore: false,
      token: undefined,
      expectedAuth: null,
      expectedError: undefined,
    },
    {
      should: 'should reject if service is unavailable',
      mockStore: false,
      token: getToken(),
      expectedAuth: null,
      expectedError: 'error in secret or public key callback',
    },
    {
      should: 'should reject invalid token',
      mockStore: true,
      token: 'not-a-token',
      expectedAuth: null,
      expectedError: 'jwt malformed',
    },
    {
      should: 'should reject forged token',
      mockStore: true,
      token: getToken({ secret: 'not-the-test-secret' }),
      expectedAuth: null,
      expectedError: 'invalid signature',
    },
    {
      should: 'should reject expired token',
      mockStore: true,
      token: getToken({ lifetime: -60 }),
      expectedAuth: null,
      expectedError: 'jwt expired',
    },
    {
      should: 'should reject token with audience mismatch',
      mockStore: true,
      token: getToken({ payloadOverrides: { aud: 'not-test-audience' } }),
      expectedAuth: null,
      expectedError: 'jwt audience invalid',
    },
    {
      should: 'should reject token missing audience',
      mockStore: true,
      token: getToken({ payloadOverrides: { aud: undefined } }),
      expectedAuth: null,
      expectedError: 'jwt audience invalid',
    },
    // testing this last also ensures `authService.error` gets properly reset
    {
      should: 'should accept valid token',
      mockStore: true,
      token: getToken(),
      expectedAuth: testJwtPayload,
      expectedError: undefined,
    },
  ])('$should', async (testCase) => {
    const authService = AuthService.getInstance()
    // mock the key set fetch (below jwks-rsa's cache and rate limit, which wrap `getSigningKey` per instance) to
    // return one key without kid whose public key is the test secret
    const keySetMock = testCase.mockStore
      ? vi
          .spyOn(JwksClient.prototype, 'getSigningKeys')
          .mockResolvedValue([{ kid: undefined, getPublicKey: () => testSecret } as unknown as SigningKey])
      : undefined
    // mock an incoming request with test case's token
    const req = {
      headers: {},
    } as Request
    if (testCase.token) {
      req.headers.authorization = `Bearer ${testCase.token}`
    }
    //... and try authorizing with that
    const [auth, authError] = await authService.authentication(req)
    if (testCase.expectedAuth) {
      expect(auth).toBeTruthy()
      // there will be additional jwt fields - do not test those
      expect(auth!['data']).toBe(testJwtPayload.data)
    } else {
      expect(auth).toBeFalsy()
    }
    if (testCase.expectedError) {
      expect(authError?.message).toMatch(testCase.expectedError)
    } else {
      expect(authError).toBeNull()
    }
    keySetMock?.mockRestore()
  })

  // Issue #740: the key set is served by a local HTTP server in place of Keycloak's certs endpoint, so these tests go
  // through jwks-rsa's real fetch, cache and rate limit.
  describe('signing key rotation', () => {
    const makeKey = (kid: string) => {
      const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
      return { kid, privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' } }
    }
    const keyA = makeKey('key-a')
    const keyB = makeKey('key-b')
    const keyUnknown = makeKey('key-unknown')

    let servedKeys: ReturnType<typeof makeKey>[] = []
    let keySetFetches = 0
    let server: Server
    let config: configuration

    beforeAll(async () => {
      server = createServer((_req, res) => {
        keySetFetches++
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ keys: servedKeys.map((key) => key.jwk) }))
      })
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
      const { port } = server.address() as AddressInfo
      config = {
        ...defaults,
        keycloak: {
          ...defaults.keycloak,
          url: `http://127.0.0.1:${port}`,
          audience: testJwtPayload.aud,
          timeout: 1000,
        },
      }
    })

    afterAll(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    })

    beforeEach(() => {
      servedKeys = []
      keySetFetches = 0
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    const sign = (key: ReturnType<typeof makeKey>) =>
      jwt.sign({ exp: Math.floor(Date.now() / 1000) + 60, ...testJwtPayload }, key.privateKey, {
        algorithm: 'RS256',
        keyid: key.kid,
      })

    const authenticate = (authService: AuthService, token: string) =>
      authService.authentication({
        headers: { authorization: `Bearer ${token}` },
        method: 'GET',
        originalUrl: '/test',
      } as Request)

    test('should accept tokens signed with a new key without restart', async () => {
      const authService = new AuthService(config)
      const loggerWarnMock = vi.spyOn(Logger.prototype, 'warn')

      servedKeys = [keyA]
      const [authA, errorA] = await authenticate(authService, sign(keyA))
      expect(errorA).toBeNull()
      expect(authA!['data']).toBe(testJwtPayload.data)
      expect(keySetFetches).toBe(1)
      expect(loggerWarnMock).not.toHaveBeenCalled()

      // Keycloak rotates its signing key
      servedKeys = [keyB]
      const [authB, errorB] = await authenticate(authService, sign(keyB))
      expect(errorB).toBeNull()
      expect(authB!['data']).toBe(testJwtPayload.data)
      expect(keySetFetches).toBe(2)
      // the rotation is logged once, as warning
      expect(loggerWarnMock).toHaveBeenCalledOnce()
      expect(loggerWarnMock.mock.calls[0][0]).toMatch(`new signing key ${keyB.kid}`)

      // key A is still cached, no fetch, no further warning
      const [, errorACached] = await authenticate(authService, sign(keyA))
      expect(errorACached).toBeNull()
      expect(keySetFetches).toBe(2)
      await authenticate(authService, sign(keyB))
      expect(loggerWarnMock).toHaveBeenCalledOnce()
      loggerWarnMock.mockRestore()
    })

    test('should reject tokens signed with a removed key once its cache entry expired', async () => {
      const authService = new AuthService(config)

      servedKeys = [keyA]
      const [, errorA] = await authenticate(authService, sign(keyA))
      expect(errorA).toBeNull()

      // key A is removed from the key set, and jwks-rsa's cache entry (10 min) expires
      servedKeys = [keyB]
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(Date.now() + 11 * 60 * 1000)
      const [auth, error] = await authenticate(authService, sign(keyA))
      expect(auth).toBeNull()
      expect(error?.message).toMatch(`Unable to find a signing key that matches '${keyA.kid}'`)
    })

    test('should reject tokens with an unknown kid and rate limit the key set fetches', async () => {
      const authService = new AuthService(config)
      servedKeys = [keyA]

      const attempts = 2 * AuthService.JWKS_REQUESTS_PER_MINUTE
      const errors: (string | undefined)[] = []
      for (let i = 0; i < attempts; i++) {
        const [auth, error] = await authenticate(authService, sign(keyUnknown))
        expect(auth).toBeNull()
        errors.push(error?.message)
      }
      expect(errors.every((message) => message?.startsWith('error in secret or public key callback'))).toBe(true)
      expect(errors.at(-1)).toMatch('Too many requests to the JWKS endpoint')
      expect(keySetFetches).toBe(AuthService.JWKS_REQUESTS_PER_MINUTE)
    })
  })

  describe('authorization', () => {
    const req = { method: 'GET', originalUrl: '/test' } as Request

    test.each([
      {
        should: 'return false when audience not configured',
        audience: undefined,
        resourceAccess: { 'test-audience': { roles: ['User'] } },
        authorizedRoles: ['User'] as AuthRole[],
        expected: false,
      },
      {
        should: 'return false when audience absent from resource_access',
        audience: 'test-audience',
        resourceAccess: {},
        authorizedRoles: ['User'] as AuthRole[],
        expected: false,
      },
      {
        should: 'return false when roles array missing',
        audience: 'test-audience',
        resourceAccess: { 'test-audience': {} },
        authorizedRoles: ['User'] as AuthRole[],
        expected: false,
      },
      {
        should: 'return false when no role matches',
        audience: 'test-audience',
        resourceAccess: { 'test-audience': { roles: ['Admin'] } },
        authorizedRoles: ['User'] as AuthRole[],
        expected: false,
      },
      {
        should: 'return true when required role present',
        audience: 'test-audience',
        resourceAccess: { 'test-audience': { roles: ['User'] } },
        authorizedRoles: ['User'] as AuthRole[],
        expected: true,
      },
      {
        should: 'return true when one of multiple roles matches',
        audience: 'test-audience',
        resourceAccess: { 'test-audience': { roles: ['User'] } },
        authorizedRoles: ['Admin', 'User'] as AuthRole[],
        expected: true,
      },
    ])('$should', ({ audience, resourceAccess, authorizedRoles, expected }) => {
      const config = Object.assign({}, defaults, {
        keycloak: { ...defaults.keycloak, audience: audience as string },
      })
      const authService = new AuthService(config)
      const auth = { resource_access: resourceAccess } as JwtPayload
      expect(authService.authorization(req, auth, authorizedRoles)).toBe(expected)
    })
  })
})
