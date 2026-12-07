// Compile-time guard only (never bundled): the declared public signature
// and the real StreamConnect must accept each other.
import type Real from './entries/sdk-core';
import type Declared from './public-api';

export type PublicApiMatchesImplementation = [
  typeof Real extends typeof Declared ? true : never,
  typeof Declared extends typeof Real ? true : never
];
