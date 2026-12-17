# Flatland Benchmarks Administrator's Guide

> [!NOTE]  
> Documentation for technical platform admins.

## Submission deadline

A benchmark (a "Round" in the `COMPETITION` setup) can have a submission deadline, `benchmarks.deadline` (a
timestamp with time zone; `NULL` = no deadline). Once it has passed:

- the backend refuses new submissions from non-admins (`POST /submissions` and `POST /submissions/skip_enqueue`
  answer 410 "Submission deadline has passed."); admins can still submit;
- the frontend shows "Submit solution" disabled for non-admins, under a note that the deadline has passed and new
  submissions are no longer accepted; admins keep the button enabled, with a note that they can still submit.

No migration sets a deadline; set it per deployment on its database, e.g. for the end of 29 June 2026 AoE:

```sql
UPDATE benchmarks SET deadline = '2026-06-30T12:00:00Z' WHERE id = '<benchmark id>';
```

Reopen a benchmark with `deadline = NULL`.

The frontend caches benchmark definitions for the whole browser session: users see a changed deadline after they
reload the page. A page left open across the deadline updates by itself when the deadline passes.

The frontend tells admins by the `Admin` role in the access token's `resource_access[<clientId>]`, the backend by
`resource_access[<keycloak.audience>]`. The frontend's `clientId` (`ts/frontend/src/environments/environment*.ts`) must
therefore equal the backend's `keycloak.audience` (`ts/backend/src/config/config.jsonc`, `fab` in both today);
otherwise admins see the button disabled, although the backend accepts their submissions.

## Login (Keycloak client)

The frontend logs users in with the Keycloak client `fab` (`authConfig` in `ts/frontend/src/environments/`), by the
authorization code flow with PKCE. Its "Valid redirect URIs" must allow both:

- `<origin>/silent-refresh.html`: the login popup, opened when a user clicks "Login".
- `<origin>` itself: the full-page login, used when the login can't open a popup, because the browser allows popups
  only after a click. This happens when a user reloads a page that needs a login (e.g. "My submissions") after the
  access token expired, and the refresh token can't renew it.

A wildcard such as `https://fab.example.org/*` covers both (the local realm in `docker/keycloak/flatland-realm.json`
uses `http://localhost:4200/*`).

## Rotating Keycloak's signing key

The backend accepts only tokens signed by a key pinned in its configuration, `keycloak.signingKeys` in
`config.jsonc`: the realm's public signing keys by key ID (kid). It never fetches keys from Keycloak. It refuses to
start when the list is empty or holds a value that is not a public key, and rejects tokens whose kid is not listed
("no signing key with kid … in keycloak.signingKeys").

```jsonc
"keycloak": {
  // ...
  "signingKeys": {
    "<kid>": "<public key: base64 SubjectPublicKeyInfo, one line>",
  },
},
```

Keycloak signs new tokens with a new key as soon as it is the active key with the highest priority
([Keycloak: Rotating keys](https://www.keycloak.org/docs/latest/server_admin/index.html#rotating-keys), which
recommends rotating every three to six months). So a new key goes into every backend's configuration before it is
activated:

1. In Keycloak, Realm settings → Keys → Providers: add a key provider (e.g. `rsa-generated`) with a priority **lower**
   than the current active key's. It is published, but does not sign tokens yet.
2. Realm settings → Keys → list: copy the new key's Kid and its "Public key".
3. Add `"<kid>": "<public key>"` to `keycloak.signingKeys` of every backend deployment, next to the current key, and
   roll them out. Each backend logs "verifying tokens with the signing keys <kid>, <kid>" at startup.
4. In Keycloak, raise the new provider's priority above the old one. New tokens are signed with the new key.
5. Once the access tokens signed with the old key have expired (the realm's access token lifespan), make the old key
   passive or delete it in Keycloak, and remove its kid from `keycloak.signingKeys` with the next rollout.

A compromised key: disable or delete it in Keycloak, remove its kid from every backend's `keycloak.signingKeys` and
roll out. Tokens signed with it are rejected as soon as each backend runs with the new configuration.

The backend warns at startup if a key does not hash to its kid (base64url SHA-256 of the key, as Keycloak derives the
kid of a generated key): usually a key pasted under the wrong kid. Keys imported into Keycloak with an explicit kid
cause the same warning on purpose.

The local stack (`docker-compose.yml`) imports `docker/keycloak/flatland-realm.json`, whose RSA key is pinned in
`ts/backend/src/config/config.jsonc`, `docker/config-demo.jsonc` and `docker/config-isolated-services.jsonc`. A change
of that key needs all three; the backend's integration tests derive it from the realm file.
