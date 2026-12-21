import * as esbuild from 'esbuild'

await esbuild.build({
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  // esbuild does not inspect tsconfig.json "files" to determine entryPoints
  // nor "outDir" to determine outfile, hence, define them here
  // https://esbuild.github.io/content-types/#tsconfig-json
  // the app, and the OpenTelemetry instrumentation loaded before it with `node --import` (src/instrumentation/)
  entryPoints: {
    'main.min': 'src/app/main.mts',
    instrumentation: 'src/instrumentation/instrumentation.mts',
  },
  outdir: '../../out-tsc/backend',
  outExtension: { '.js': '.mjs' },
})