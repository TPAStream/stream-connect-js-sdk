/**
 * Public type surface of the package. `npm run build:types` compiles
 * this file (and what it imports) into `types/`, which the `types`
 * conditions in package.json point at. Both `stream-connect-sdk` and
 * `stream-connect-sdk/headless` export the same function.
 *
 * Keep this file free of React types so consumers need no `@types/react`.
 * `publicApi.typecheck.ts` fails `npm run test:types` if the signature
 * drifts from the real implementation in `entries/sdk-core.tsx`.
 */
import type { SDKInitOptions } from './types-init';

export type {
  InitEmployer,
  InitTenant,
  InitTheme,
  InitUser,
  SDKInitOptions
} from './types-init';

declare const StreamConnect: (options: SDKInitOptions) => void;

export default StreamConnect;
