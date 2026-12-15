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
