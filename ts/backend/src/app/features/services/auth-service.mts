import { AuthRole } from '@common/interfaces'
import type { Request } from 'express'
import jwt, { JwtPayload, VerifyCallback } from 'jsonwebtoken'
import { JwksClient } from 'jwks-rsa'
import { configuration } from '../config/config.mjs'
import { Logger } from '../logger/logger.mjs'
import { Service } from './service.mjs'

const logger = new Logger('auth-service')

export class AuthService extends Service {
  /** Upper bound of key set fetches per minute for tokens whose kid is not cached. */
  static readonly JWKS_REQUESTS_PER_MINUTE = 10

  private readonly jwksUri: string
  private readonly jwks: JwksClient
  /** kids of the signing keys used so far; only keys from Keycloak's key set get here. */
  private readonly usedKids = new Set<string>()

  constructor(config: configuration) {
    super(config)
    // as-per-standard uri where JWT key set can be found
    this.jwksUri = `${config.keycloak.url}/realms/${config.keycloak.realm}/protocol/openid-connect/certs`
    // jwks-rsa caches signing keys per kid (default 5 entries, 10 min) and fetches the key set again when a token
    // names an unknown kid, so a key rotation in Keycloak needs no restart. The rate limit bounds those fetches when
    // tokens with unknown kids come in.
    this.jwks = new JwksClient({
      jwksUri: this.jwksUri,
      timeout: config.keycloak.timeout,
      cache: true,
      rateLimit: true,
      jwksRequestsPerMinute: AuthService.JWKS_REQUESTS_PER_MINUTE,
    })
  }

  // Used in jwt.verify to get the public key for the token's kid.
  private getKey = (header: jwt.JwtHeader, callback: jwt.SigningKeyCallback) => {
    this.jwks
      .getSigningKey(header.kid)
      .then((key) => {
        this.logNewSigningKey(key.kid)
        callback(null, key.getPublicKey())
      })
      .catch((err) => {
        logger.error(`failed fetching signing key ${header.kid} from ${this.jwksUri}: ${err}`)
        callback(err)
      })
  }

  // The first key is logged as info, every later new kid as warning: it means Keycloak rotated its signing key (or
  // has more than one active key).
  private logNewSigningKey(kid: string) {
    if (this.usedKids.has(kid)) return
    if (this.usedKids.size === 0) {
      logger.info(`verifying tokens with signing key ${kid} from ${this.jwksUri}`)
    } else {
      logger.warn(
        `new signing key ${kid} from ${this.jwksUri} (key rotation in Keycloak?), keys used before: ${[...this.usedKids].join(', ')}`,
      )
    }
    this.usedKids.add(kid)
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
