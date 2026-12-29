const esm = require('../jest.esm');
const swcOptions = require('../../../jest.swc');

/** Integration specs: the real app against the seeded database, one at a time. */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '..',
  testRegex: '.*\\.int-spec\\.ts$',
  transform: {
    '^.+\\.ts$': ['@swc/jest', swcOptions],
    ...esm.esmTransform,
  },
  transformIgnorePatterns: esm.transformIgnorePatterns,
  testEnvironmentOptions: esm.testEnvironmentOptions,
  moduleNameMapper: {
    '^@vault/common/(.*)$': '<rootDir>/../common/dist/$1',
    '^@vault/common$': '<rootDir>/../common/dist',
  },
  testEnvironment: 'node',
  setupFilesAfterEnv: ['<rootDir>/test/setup-env.js'],
  testTimeout: 30000,
  maxWorkers: 1,
};
