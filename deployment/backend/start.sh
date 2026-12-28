#! /bin/bash
set -euo pipefail
# hand the password to flyway in its environment before tracing starts, so the trace never shows it
export FLYWAY_PASSWORD="${POSTGRES_PASSWORD}"
set -x

if [[ ! -z "$CUSTOMIZATION" ]]; then
   cp -R /usr/src/public.${CUSTOMIZATION}/* /usr/src/app/dist/backend/public/
fi


flyway -url=jdbc:postgresql://${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB} -schemas=public -user=${POSTGRES_USER} migrate -connectRetries=60 -baselineOnMigrate=true
unset FLYWAY_PASSWORD
cd /usr/src/app/dist/backend/app
# instrumentation.mjs only starts OpenTelemetry when OTEL_TRACES_EXPORTER is set
node --import ./instrumentation.mjs main.min.mjs $@
