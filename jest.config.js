module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/tests'],
  // Measure every runtime script, including the service worker that only the
  // behaviour tests load, so the threshold reflects the real state of the
  // project.
  collectCoverageFrom: ['*.js', '!eslint.config.js', '!jest.config.js'],
  coverageReporters: ['text-summary'],
  // Floors slightly below the current state (67/55/70/70): small refactors are
  // fine, a real loss of tests is not.
  coverageThreshold: {
    global: {
      statements: 65,
      branches: 53,
      functions: 69,
      lines: 68,
    },
  },
};
