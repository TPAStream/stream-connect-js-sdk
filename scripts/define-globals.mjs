// Loaded with `node --import` by the unit-test runner so code that reads
// build-time globals (webpack DefinePlugin) works without a bundler.
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
);
globalThis.__SDK_VERSION__ = pkg.version;
