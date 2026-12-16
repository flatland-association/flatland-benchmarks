import { AuthRole } from '@common/interfaces'
import type { Request } from 'express'
import jwt, { JwtPayload, VerifyCallback } from 'jsonwebtoken'
import { createHash, createPublicKey, KeyObject } from 'node:crypto'
import { configuration } from '../config/config.mjs'
import { Logger } from '../logger/logger.mjs'
import { Service } from './service.mjs'

const logger = new Logger('auth-service')

/**
 * The key ID (kid) Keycloak gives a generated key: base64url SHA-256 of its SubjectPublicKeyInfo (DER), as
 * `KeyUtils.createKeyId` in Keycloak's source. Keys imported into Keycloak with an explicit kid differ.
 */
export const keycloakKeyId = (spki: Buffer) => createHash('sha256').update(spki).digest('base64url')

export class AuthService extends Service {
  /** The public keys from `keycloak.signingKeys`, by kid. Fixed for the life of the process. */
  private readonly signingKeys: Map<string, KeyObject>

  /**
   * @throws Error if `keycloak.signingKeys` is empty or holds a value that is not a public key, so a misconfigured
   * backend fails at startup instead of rejecting every token.
   */
  constructor(config: configuration) {
    super(config)
    this.signingKeys = AuthService.parseSigningKeys(config.keycloak.signingKeys)
    logger.info(`verifying tokens with the signing keys ${[...this.signingKeys.keys()].join(', ')}`)
  }

  private static parseSigningKeys(signingKeys: unknown) {
    if (typeof signingKeys !== 'object' || signingKeys === null || Array.isArray(signingKeys)) {
      throw new Error('keycloak.signingKeys must be an object that maps each kid to its public key')
    }
    const entries = Object.entries(signingKeys)
    if (entries.length === 0) {
      throw new Error(
        'keycloak.signingKeys is empty: add the realm\'s public signing key by kid (docs/ADMINISTRATION.md, "Rotating Keycloak\'s signing key")',
      )
    }
    return new Map(
      entries.map(([kid, value]) => {
        const notAPublicKey = (reason: string) =>
          new Error(
            `keycloak.signingKeys: the value for kid ${JSON.stringify(kid)} is not a public key (expected the base64 SubjectPublicKeyInfo that Keycloak shows as "Public key", not its "Certificate"): ${reason}`,
          )
        if (typeof value !== 'string') {
          throw notAPublicKey(`got ${value === null ? 'null' : typeof value}`)
        }
        // accept the bare base64 the admin console shows, and the same wrapped as a PEM public key
        const der = Buffer.from(value.replace(/-----(BEGIN|END) PUBLIC KEY-----|\s/g, ''), 'base64')
        let key: KeyObject
        try {
          key = createPublicKey({ key: der, format: 'der', type: 'spki' })
        } catch (err) {
          throw notAPublicKey(`${err}`)
        }
        // a mismatch usually means a key pasted under the wrong kid; keys imported with an explicit kid differ on purpose
        if (keycloakKeyId(der) !== kid) {
          logger.warn(`keycloak.signingKeys: the key for kid ${JSON.stringify(kid)} does not hash to that kid`)
        }
        return [kid, key] as const
      }),
    )
  }

  // Used in jwt.verify to get the public key for the token's kid. Tokens with another kid are rejected without
  // contacting Keycloak.
  private getKey = (header: jwt.JwtHeader, callback: jwt.SigningKeyCallback) => {
    const key = header.kid === undefined ? undefined : this.signingKeys.get(header.kid)
    if (key) {
      callback(null, key)
    } else {
      callback(new Error(`no signing key with kid ${JSON.stringify(header.kid)} in keycloak.signingKeys`))
    }
  }

  /**
   * Returns authorization details (plain object) if client provided a valid
   * authorization token and `null` if they didn't.
   * If the provided token can not be verified, an error will be thrown.
   * @param req Request object to extract authorization header from.
   */
  async authentication(req: Request) {
    logger.debug(`authorizing token for request on ${req.method} ${req.originalUrl}`)

    const token = req.headers.authorization?.split(' ')[1]

    if (!token) {
      logger.debug(`no token provided`)
      return [null, null]
    }
    /**
     * `VerifyErrors` that occurred during `authentication`.
     */
    return new Promise<[JwtPayload | null, jwt.VerifyErrors | null]>((resolve) => {
      const verifyCallback: VerifyCallback<JwtPayload | string> = (
        error: jwt.VerifyErrors | null,
        decoded: string | JwtPayload | undefined,
      ): void => {
        if (error) {
          logger.error(`token verification for request on ${req.method} ${req.originalUrl} failed: ${error} `)
          return resolve([null, error])
        }
        logger.debug(`token verification successful for request on ${req.method} ${req.originalUrl}.`)
        logger.trace(`authenticated subject ${(decoded as JwtPayload).sub}`)
        return resolve([decoded as JwtPayload, null])
      }
      logger.debug(`verifying token for request on ${req.method} ${req.originalUrl}`)
      jwt.verify(token, this.getKey, { audience: this.config.keycloak.audience }, verifyCallback)
    })
  }

  authorization(req: Request, auth: JwtPayload, authorizedRoles: AuthRole[]) {
    const audience = this.config?.keycloak?.audience
    if (!audience) {
      logger.error(`Misconfiguration: keycloak.audience is not set.`)
      return false
    }
    const roles = auth?.['resource_access']?.[audience]?.['roles']
    logger.debug(
      `checking authorization in token for request on ${req.method} ${req.originalUrl}. Roles provided: ${roles}. Roles required: ${authorizedRoles}`,
    )
    return Array.isArray(roles) && authorizedRoles.some((role) => roles.includes(role))
  }
}
