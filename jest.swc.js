/**
 * Options of @swc/jest, Jest's TypeScript transform. It does not check types:
 * `pnpm typecheck` covers the specs. Nest injects by decorator metadata, so
 * `transform` must match what the backend is built with.
 */
module.exports = {
  swcrc: false,
  jsc: {
    target: 'es2021',
    parser: { syntax: 'typescript', decorators: true, dynamicImport: true },
    transform: {
      legacyDecorator: true,
      decoratorMetadata: true,
      useDefineForClassFields: false,
    },
    keepClassNames: true,
  },
  module: { type: 'commonjs' },
};
