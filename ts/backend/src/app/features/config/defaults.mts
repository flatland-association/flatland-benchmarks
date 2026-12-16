export const defaults = {
  /* Public API */
  api: {
    host: '0.0.0.0',
    port: 8000,
  },
  /* Celery broker endpoint */
  amqp: {
    host: 'localhost',
    port: 5672,
  },
  /* Postgres database server */
  postgres: {
    host: 'localhost',
    port: 5432,
    user: 'benchmarks',
    password: 'benchmarks',
    database: 'benchmarks',
  },
  /* Keycloak endpoint */
  keycloak: {
    url: 'http://localhost:8081', // http[s]://[host][:port]
    realm: 'flatland',
    audience: 'fab', // must be present in JWT's aud
    timeout: 30000, // ms
    // The realm's public signing keys the backend accepts tokens from, by key ID (kid): base64 SubjectPublicKeyInfo,
    // as Keycloak's admin console shows under Realm settings > Keys > "Public key". Must not be empty: the backend
    // refuses to start without them. See docs/ADMINISTRATION.md, "Rotating Keycloak's signing key".
    signingKeys: {} as Record<string, string>,
  },
  submissions: {
    global: {
      dailyLimit: null,
    },
  },
}
