import { AuthRole } from '@common/interfaces'
import type { Request } from 'express'
import jwt, { JwtPayload } from 'jsonwebtoken'
import { createHash, generateKeyPairSync, KeyObject } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { configuration } from '../config/config.mjs'
import { defaults } from '../config/defaults.mjs'
import { Logger } from '../logger/logger.mjs'
import { AuthService } from './auth-service.mjs'

describe('Auth Service', () => {
  const testJwtPayload = {
    aud: 'test-audience',
    data: 'test',
  }

  // an RSA key pair whose kid is derived as Keycloak derives it for generated keys
  const makeKey = () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const spki = publicKey.export({ type: 'spki', format: 'der' })
    return { kid: createHash('sha256').update(spki).digest('base64url'), privateKey, spki: spki.toString('base64') }
  }
  type TestKey = ReturnType<typeof makeKey>
  const keyA = makeKey()
  const keyB = makeKey()
  const keyUnpinned = makeKey()

  const configWith = (signingKeys: Record<string, string>): configuration => ({
    ...defaults,
    keycloak: { ...defaults.keycloak, audience: testJwtPayload.aud, signingKeys },
  })
  const pinned = (...keys: TestKey[]) => Object.fromEntries(keys.map((key) => [key.kid, key.spki]))

  const getToken = (options?: {
    lifetime?: number
    privateKey?: KeyObject
    kid?: string
    payloadOverrides?: Partial<typeof testJwtPayload>
  }) => {
    // `kid: undefined` signs a token without kid
    const kid = options && 'kid' in options ? options.kid : keyA.kid
    return jwt.sign(
      {
        exp: Math.floor(Date.now() / 1000) + (options?.lifetime ?? 60),
        ...testJwtPayload,
        ...options?.payloadOverrides,
      },
      options?.privateKey ?? keyA.privateKey,
      { algorithm: 'RS256', ...(kid !== undefined && { keyid: kid }) },
    )
  }

  const authenticate = (authService: AuthService, token?: string) =>
    authService.authentication({
      headers: token ? { authorization: `Bearer ${token}` } : {},
      method: 'GET',
      originalUrl: '/test',
    } as Request)

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test.each([
    {
      should: 'should reject missing token',
      token: undefined,
      expectedError: undefined,
    },
    {
      should: 'should reject invalid token',
      token: 'not-a-token',
      expectedError: 'jwt malformed',
    },
    {
      should: 'should reject forged token',
      token: getToken({ privateKey: keyUnpinned.privateKey, kid: keyA.kid }),
      expectedError: 'invalid signature',
    },
    {
      should: 'should reject token with a kid that is not pinned',
      token: getToken({ privateKey: keyUnpinned.privateKey, kid: keyUnpinned.kid }),
      expectedError: `no signing key with kid "${keyUnpinned.kid}" in keycloak.signingKeys`,
    },
    {
      should: 'should reject token without kid',
      token: getToken({ kid: undefined }),
      expectedError: 'no signing key with kid undefined in keycloak.signingKeys',
    },
    {
      should: 'should reject token signed with HS256 and a pinned public key as secret',
      token: jwt.sign({ ...testJwtPayload }, keyA.spki, { algorithm: 'HS256', keyid: keyA.kid }),
      expectedError: 'invalid algorithm',
    },
    {
      should: 'should reject expired token',
      token: getToken({ lifetime: -60 }),
      expectedError: 'jwt expired',
    },
    {
      should: 'should reject token with audience mismatch',
      token: getToken({ payloadOverrides: { aud: 'not-test-audience' } }),
      expectedError: 'jwt audience invalid',
    },
    {
      should: 'should reject token missing audience',
      token: getToken({ payloadOverrides: { aud: undefined } }),
      expectedError: 'jwt audience invalid',
    },
    {
      should: 'should accept valid token',
      token: getToken(),
      expectedError: null,
    },
  ])('$should', async ({ token, expectedError }) => {
    const [auth, authError] = await authenticate(new AuthService(configWith(pinned(keyA))), token)
    if (expectedError === null) {
      expect(authError).toBeNull()
      // there will be additional jwt fields - do not test those
      expect(auth!['data']).toBe(testJwtPayload.data)
    } else {
      expect(auth).toBeNull()
      if (expectedError === undefined) {
        expect(authError).toBeNull()
      } else {
        expect(authError?.message).toMatch(expectedError)
      }
    }
  })

  describe('pinned signing keys', () => {
    test('should accept tokens of every pinned key, e.g. the old and the new one during a rotation', async () => {
      const authService = new AuthService(configWith(pinned(keyA, keyB)))
      for (const key of [keyA, keyB]) {
        const [auth, error] = await authenticate(authService, getToken({ privateKey: key.privateKey, kid: key.kid }))
        expect(error).toBeNull()
        expect(auth!['data']).toBe(testJwtPayload.data)
      }
    })

    test('should reject tokens of a key removed from the configuration', async () => {
      const authService = new AuthService(configWith(pinned(keyB)))
      const [auth, error] = await authenticate(authService, getToken())
      expect(auth).toBeNull()
      expect(error?.message).toMatch(`no signing key with kid "${keyA.kid}"`)
    })

    test('should accept a key given as PEM', async () => {
      const pem = `-----BEGIN PUBLIC KEY-----\n${keyA.spki.match(/.{1,64}/g)!.join('\n')}\n-----END PUBLIC KEY-----\n`
      const [, error] = await authenticate(new AuthService(configWith({ [keyA.kid]: pem })), getToken())
      expect(error).toBeNull()
    })

    test('should quote the kid of a rejected token in its error', async () => {
      const kid = 'evil\nERROR forged log line'
      const [, error] = await authenticate(
        new AuthService(configWith(pinned(keyA))),
        getToken({ privateKey: keyUnpinned.privateKey, kid }),
      )
      expect(error?.message).toMatch(JSON.stringify(kid))
      expect(error?.message).not.toContain('\n')
    })

    // the local realm's RSA certificate, as Keycloak's "Certificate" button shows it (vitest runs in ts/backend)
    const realm = JSON.parse(readFileSync('../../docker/keycloak/flatland-realm.json', { encoding: 'utf8' }))
    const realmCertificate: string = realm.components['org.keycloak.keys.KeyProvider'].find(
      (component: { name: string }) => component.name === 'rsa-generated',
    ).config.certificate[0]

    test.each<{ should: string; signingKeys: unknown; expected: string }>([
      {
        should: 'should refuse to start without signing keys',
        signingKeys: {},
        expected: 'keycloak.signingKeys is empty',
      },
      {
        should: 'should refuse to start with a value that is not a public key',
        signingKeys: { 'some-kid': 'not a key' },
        expected: 'the value for kid "some-kid" is not a public key',
      },
      {
        should: 'should name the expected format for a certificate',
        signingKeys: { 'some-kid': realmCertificate },
        expected: 'expected the base64 SubjectPublicKeyInfo that Keycloak shows as "Public key", not its "Certificate"',
      },
      {
        should: 'should refuse to start with a value that is not a string',
        signingKeys: { 'some-kid': null },
        expected:
          'the value for kid "some-kid" is not a public key (expected the base64 SubjectPublicKeyInfo that Keycloak shows as "Public key", not its "Certificate"): got null',
      },
      {
        should: 'should refuse to start when signing keys are not an object',
        signingKeys: ['a-key'],
        expected: 'keycloak.signingKeys must be an object that maps each kid to its public key',
      },
    ])('$should', ({ signingKeys, expected }) => {
      expect(() => new AuthService(configWith(signingKeys as Record<string, string>))).toThrow(expected)
    })

    test('should warn when a key does not hash to its kid', () => {
      const loggerWarnMock = vi.spyOn(Logger.prototype, 'warn')
      new AuthService(configWith({ 'other-kid': keyA.spki }))
      expect(loggerWarnMock).toHaveBeenCalledOnce()
      expect(loggerWarnMock.mock.calls[0][0]).toMatch('the key for kid "other-kid" does not hash to that kid')
      new AuthService(configWith(pinned(keyA)))
      expect(loggerWarnMock).toHaveBeenCalledOnce()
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
      const config = configWith(pinned(keyA))
      config.keycloak.audience = audience as string
      const authService = new AuthService(config)
      const auth = { resource_access: resourceAccess } as JwtPayload
      expect(authService.authorization(req, auth, authorizedRoles)).toBe(expected)
    })
  })
})
