const swcOptions = require('../../jest.swc');

/** Unit specs. Child processes and the backend are faked; nothing reaches the network. */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': ['@swc/jest', swcOptions],
  },
  moduleNameMapper: {
    '^@vault/common/(.*)$': '<rootDir>/../../common/dist/$1',
    '^@vault/common$': '<rootDir>/../../common/dist',
  },
  testEnvironment: 'node',
  maxWorkers: 2,
};
