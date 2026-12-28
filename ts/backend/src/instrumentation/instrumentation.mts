/**
 * OpenTelemetry for the backend, loaded before the app with `node --import ./instrumentation.mjs main.min.mjs`
 * (`deployment/backend/start.sh`, `private:serve`).
 *
 * Does nothing unless `OTEL_TRACES_EXPORTER` is set to an exporter (e.g. `otlp`), so images and local runs without a
 * collector stay quiet. Everything else is configured by the standard `OTEL_*` variables
 * (`OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_METRICS_EXPORTER`, `OTEL_RESOURCE_ATTRIBUTES`, …), see `observability/README.md`.
 *
 * The backend is an ES module bundle with its packages external (`esbuild.mjs`): `express`, `amqplib` and `http` are
 * imported from `node_modules` at run time and can be patched, but ES module imports only through OpenTelemetry's
 * loader hook, which therefore is registered here, before the app is imported.
 */
import { register } from 'node:module'

import { AmqplibInstrumentation } from '@opentelemetry/instrumentation-amqplib'
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express'
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'
import { NodeSDK } from '@opentelemetry/sdk-node'

const exporter = process.env['OTEL_TRACES_EXPORTER']

// no top-level await here: an `--import` module awaiting imports after `register()` hung the backend at startup
// (node 23.5, deployment/backend/Dockerfile, no output after `node --import`); static imports load before the hook
// is registered, and the app itself is imported only after this module has finished, so it still goes through the hook.
// Even so, node 23.5 hung in about one start in five while loading the app through the hook (idle event loop, no
// output, the hook disabled: no hang); the image therefore runs node 22 LTS, as CI does.
if (exporter && exporter !== 'none') {
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url)

  const sdk = new NodeSDK({
    serviceName: process.env['OTEL_SERVICE_NAME'] ?? `fab-backend-${process.env['CUSTOMIZATION'] ?? 'fab'}`,
    // only what the backend uses; the database spans come from SqlService (postgres.js has no instrumentation)
    instrumentations: [
      new HttpInstrumentation({
        // the probes and the docs would drown the requests worth following
        ignoreIncomingRequestHook: (request) => /^\/(health|api-docs)/.test(request.url ?? ''),
      }),
      new ExpressInstrumentation(),
      new AmqplibInstrumentation(),
    ],
  })
  sdk.start()

  // flush the last spans when the container stops; exit anyway after 5 s, so a shutdown that never finishes (e.g. a
  // start hung while loading the app) can't keep the process alive until the SIGKILL
  process.once('SIGTERM', () => {
    setTimeout(() => process.exit(0), 5000).unref()
    sdk.shutdown().finally(() => process.exit(0))
  })
}
