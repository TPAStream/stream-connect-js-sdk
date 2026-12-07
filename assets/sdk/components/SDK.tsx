import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { useActiveValidations } from '../contexts/ActiveValidationsContext';
import { ValidationStreamRunner } from '../contexts/ValidationStreamRunner';
import { SpinnerIcon } from '../icons';
import { sdkHttpMaker } from '../services/http';
import {
  getFixCredentials,
  getPayer,
  getPolicyHolder,
  getSDK,
  getTerms,
  postCredentials
} from '../services/requests';
import type { ServerContent } from '../services/serverContent';
import type {
  StreamEmployer,
  StreamPayer,
  StreamPolicyHolder,
  StreamPolicyHolderShort,
  StreamTenant,
  StreamUser
} from '../types';
import type { SDKInitOptions } from '../types-init';
import { Alert } from '../ui/Alert';
import { Card } from '../ui/Card';
import { Stack } from '../ui/Stack';
import { Text, Title } from '../ui/Title';
import { attentionSummary } from '../util/login-status';
import { ActiveValidationsHero } from './ActiveValidationsHero';
import { ActiveValidationsPanel } from './ActiveValidationsPanel';
import { ChoosePayer } from './ChoosePayer';
import { EnterCredentials } from './EnterCredentials';
import { FinishedEasyEnroll } from './FinishedEasyEnroll';
import { FixCredentials } from './FixCredentials';
import { PolicyHolderDetail } from './PolicyHolderDetail';
import { SelectEnrollProcess } from './SelectEnrollProcess';
import { TermsOfUse } from './TermsOfUse';
import { credentialsFormKey, withTermsOverlay } from './credentialsResolver';
import { enrollmentParams } from './enrollmentParams';
import { createEntryGate, valueKey } from './entryGate';

const VERSION = __SDK_VERSION__;

// The id comes from the browser's cryptographic generator. `randomUUID`
// needs a secure context; `getRandomValues` does not, so it covers
// older browsers. With no `crypto` at all (server-side rendering) the id
// is a timestamp: never `Math.random()`, which is predictable.
const makeSdkStateId = (): string => {
  const c = typeof crypto !== 'undefined' ? crypto : undefined;
  if (c?.randomUUID) {
    return c.randomUUID();
  }
  if (c?.getRandomValues) {
    const bytes = c.getRandomValues(new Uint8Array(16));
    return `sdk-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
  return `sdk-${Date.now()}`;
};

interface SDKProps extends SDKInitOptions {
  /** Computed inside the entry; passed in here so the controller
   * doesn't need to recompute on every state transition. */
  resolvedPAA?: boolean;
  resolvedPAASingle?: boolean;
}

interface SDKState {
  step: number | null;
  loading: boolean;
  termsOfUse: boolean;
  streamUser: StreamUser | null;
  streamTenant: StreamTenant | null;
  streamPayers: StreamPayer[] | null;
  streamPayer: StreamPayer | null;
  streamEmployer: StreamEmployer | null;
  dependent: boolean;
  taskId: string | null;
  taskToken: string | null;
  policyHolderId: number | null;
  credentialsValid: boolean | null;
  streamPolicyHolder: StreamPolicyHolder | null;
  finishedEasyEnrollPending: boolean | null;
  terms: ServerContent | null;
  error: string | null;
  // No copy of the credentials form's values lives here. Up to 0.8.8 a
  // `formData` field held one (password included) from "View Terms of
  // Use" until the next submit, and it prefilled the next form mounted,
  // even another carrier's. See initialCredentialValues.
}

const defaultState: SDKState = {
  step: null,
  loading: true,
  termsOfUse: false,
  streamUser: null,
  streamTenant: null,
  streamPayers: null,
  streamPayer: null,
  streamEmployer: null,
  dependent: false,
  taskId: null,
  taskToken: null,
  policyHolderId: null,
  credentialsValid: null,
  streamPolicyHolder: null,
  finishedEasyEnrollPending: null,
  terms: null,
  error: null
};

export const SDK = (props: SDKProps) => {
  const [state, setState] = useState<SDKState>(defaultState);
  const initialized = useRef(false);
  const { addValidation, validations } = useActiveValidations();
  const useNonBlockingValidation = props.realTimeVerification !== false;

  // Fix-credentials mode is derived from connectAccessToken presence,
  // not from the legacy `fixCredentials` flag (which is now deprecated
  // and ignored, see entries/sdk.tsx normalizeOptions for the
  // deprecation warning). The backend `/sdk-api/fix-credentials`
  // endpoint requires a connect access token, so the token's presence
  // at init time IS the signal for "the customer wants the manage-
  // your-carriers view." Customers without the token continue to get
  // the standard choose-payer flow.
  const inFixMode = !!props.connectAccessToken;

  // Refresh user.policy_holders via whichever endpoint the SDK has
  // access to in this session. Fix-credentials mode uses the
  // `/sdk-api/fix-credentials` endpoint (gated by connectAccessToken);
  // standard enrollment uses the regular `tpastream_sdk` init endpoint.
  // Using fix-credentials in standard mode consistently hits the catch
  // path and leaves stale data on the picker (e.g. just-submitted
  // carriers don't show up in usedPayers).
  const refreshUserPolicyHolders = useCallback(async () => {
    if (!state.streamUser) return null;
    if (inFixMode) {
      const { user } = await getFixCredentials({
        email: state.streamUser.email
      });
      return user;
    }
    // getSDK is the standard init endpoint. The post body's identity
    // fields (employer + user) come from props directly: the SDK was
    // originally initialized with them and they don't change
    // mid-session. (state.streamEmployer is the backend-shaped
    // StreamEmployer, which has different fields from the InitEmployer
    // getSDK expects, so we don't use it here.)
    const result = await getSDK({
      employer: props.employer,
      user: props.user ?? {
        firstName: '',
        lastName: '',
        email: state.streamUser.email
      },
      isDemo: !!props.isDemo
    });
    return result.user ?? null;
  }, [state.streamUser, inFixMode, props.employer, props.user, props.isDemo]);

  // Refresh the user's PH list whenever a validation FIRST reaches a
  // terminal state. The runner already calls getPolicyHolder for the
  // individual PH (to refine credentialsValid in the context), but the
  // FixCredentials list renders from streamUser.policy_holders which
  // doesn't include the newly-minted last_successful_crawl_end until
  // we refetch the user. Track which task ids we've already refreshed
  // so a stale terminal-state validation in the array doesn't trigger
  // a refetch on every unrelated state change. Without this guard, a
  // single failed validation lingering in the panel caused every later
  // SSE event on any *other* validation to refetch the whole user.
  const refreshedForTaskIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    const newlyCompleted = validations.filter(
      (v) =>
        (v.state === 'success' || v.state === 'failure') &&
        !refreshedForTaskIds.current.has(v.taskId)
    );
    if (newlyCompleted.length === 0) return;
    if (!state.streamUser) return;
    for (const v of newlyCompleted) refreshedForTaskIds.current.add(v.taskId);
    refreshUserPolicyHolders()
      .then((user) => {
        if (!user) return;
        setState((prev) =>
          prev.streamUser ? { ...prev, streamUser: user } : prev
        );
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validations]);

  // Fire the legacy `doneRealtime` callback once per validation as it
  // enters the realtime phase. The 0.7.x SDK fired this at mount of
  // the (now-deleted) RealTimeVerification component; the equivalent
  // moment in 0.8 is when a validation first appears in the active set.
  // Tracked in a ref so we don't re-fire on every render of the
  // validations array.
  const announcedRealtime = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!props.doneRealtime) return;
    for (const v of validations) {
      // Skip synthetic PAA "Connected" toasts (showInteropSuccessToast):
      // they're terminal cards with no SSE stream (empty taskToken), so
      // announcing them as realtime validations would mislead integrators
      // into thinking a stream started.
      if (!v.taskToken) continue;
      if (!announcedRealtime.current.has(v.taskId)) {
        announcedRealtime.current.add(v.taskId);
        props.doneRealtime();
      }
    }
  }, [validations, props.doneRealtime]);

  // Stable per-instance state-id. The 0.7.x entry generated one with
  // crypto.getRandomValues; makeSdkStateId prefers crypto.randomUUID.
  // Customers can override by passing entrySdkStateId. The X-SDK-State-Id
  // header lets server logs correlate every request in one wizard run.
  const sdkStateId = useRef<string>(props.entrySdkStateId || makeSdkStateId());

  // Initialize the HTTP client once on mount with the customer's tokens.
  useEffect(() => {
    sdkHttpMaker({
      apiToken: props.apiToken,
      connectAccessToken: props.connectAccessToken,
      connectAccessTokenRefreshFn: props.connectAccessTokenRefreshFn,
      onConnectAccessTokenExpired: props.onConnectAccessTokenExpired,
      version: VERSION,
      isDemo: props.isDemo,
      sdkStateId: sdkStateId.current,
      tenant: props.tenant,
      _overrideBaseUrl: props._overrideBaseUrl
    });
    // The token-expiry hooks (refresh fn + callback) are stashed
    // module-locally inside sdkHttpMaker, so they're not in this
    // effect's deps. They're identity references the customer passes
    // once at init() time; redefining them per-render would defeat the
    // expiry-detection cache anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    props.apiToken,
    props.connectAccessToken,
    props.isDemo,
    props.tenant,
    props._overrideBaseUrl
  ]);

  const setStepConfigError = useCallback(
    (error: string) => {
      setState((prev) => ({ ...prev, loading: false, step: -1, error }));
      props.handleInitErrors?.(error);
    },
    [props.handleInitErrors]
  );

  const setStep1 = useCallback(() => {
    setState((prev) => ({
      ...prev,
      loading: false,
      step: 1,
      termsOfUse: false,
      streamPayer: null,
      policyHolderId: null,
      streamPolicyHolder: null
    }));
  }, []);

  const setStep2 = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true }));
    if (!state.streamUser) return;
    getFixCredentials({ email: state.streamUser.email })
      .then(({ user }) => {
        setState((prev) => ({
          ...prev,
          loading: false,
          step: 2,
          termsOfUse: false,
          streamPayer: null,
          policyHolderId: null,
          streamPolicyHolder: null,
          streamUser: user
        }));
      })
      .catch(() => {
        // Without this catch the spinner would never clear if the
        // fix-credentials API failed — user is stuck on loading.
        setStepConfigError(
          "Couldn't load your carriers. Please reload the page."
        );
      });
  }, [state.streamUser, setStepConfigError]);

  const setStep3 = useCallback(() => {
    setState((prev) => ({
      ...prev,
      loading: false,
      step: 3,
      termsOfUse: false,
      streamPayer: null,
      policyHolderId: null
    }));
  }, []);

  const setStep4 = useCallback(
    (args: {
      payer?: StreamPayer;
      dependent?: boolean;
      policyHolder?: StreamPolicyHolderShort;
    }) => {
      const { payer, dependent, policyHolder } = args;
      if (policyHolder && !payer) {
        setStepConfigError(
          "This account's carrier isn't enabled for this employer. Please contact your administrator."
        );
        return;
      }
      if (!state.streamUser || !state.streamEmployer) return;

      setState((prev) => ({
        ...prev,
        ...(policyHolder && {
          streamPolicyHolder: policyHolder as unknown as StreamPolicyHolder,
          policyHolderId: policyHolder.id
        })
      }));

      if (!payer) {
        setState((prev) => ({
          ...prev,
          loading: false,
          dependent: dependent ?? prev.dependent,
          termsOfUse: false,
          step: 4,
          taskId: null
        }));
        return;
      }

      if (state.streamPayer && state.streamPayer.id === payer.id) {
        setState((prev) => ({
          ...prev,
          loading: false,
          dependent: dependent ?? prev.dependent,
          streamPayer: payer,
          termsOfUse: false,
          step: 4,
          taskId: null
        }));
        return;
      }

      setState((prev) => ({ ...prev, loading: true }));
      const usePAASingle =
        props.resolvedPAASingle ??
        props.enablePatientAccessAPISinglePage ??
        props.enableInteropSinglePage;
      const referer = usePAASingle
        ? props.webViewDelegation
          ? 'sdk_interop_done_delegation'
          : window.location.origin +
            window.location.pathname +
            window.location.search +
            (window.location.search
              ? '&forceTPAStreamSdkEnd=1'
              : '?forceTPAStreamSdkEnd=1')
        : undefined;

      getPayer({
        payerId: payer.id,
        employerId: state.streamEmployer.id,
        email: state.streamUser.email,
        referer
      })
        .then((payerResponse) => {
          setState((prev) => ({
            ...prev,
            loading: false,
            dependent: dependent ?? prev.dependent,
            streamPayer: payerResponse,
            termsOfUse: false,
            step: 4,
            taskId: null
          }));
        })
        .catch(() => {
          // Without this catch the spinner would never clear if the
          // getPayer API call rejected — user is stuck on loading.
          setStepConfigError(
            "Couldn't load carrier configuration. Please try again."
          );
        });
    },
    [
      state.streamUser,
      state.streamEmployer,
      state.streamPayer,
      props.resolvedPAASingle,
      props.enablePatientAccessAPISinglePage,
      props.enableInteropSinglePage,
      props.webViewDelegation,
      setStepConfigError
    ]
  );

  // Push a one-off "Connected" card into the floating panel for a PAA
  // (OAuth) carrier connection. Unlike a credential submit there's no
  // celery task to stream — the carrier link is already confirmed — so
  // we add a synthetic validation already in the terminal `success`
  // state with `terminalConfirmed: true`. The ValidationStreamRunner
  // skips any validation already success/failure/pending_async, so this
  // never opens an SSE stream; the panel just renders it and
  // auto-dismisses after the success hold. Used by both interop return
  // paths (single-page redirect on init, and the popup poll-success
  // branch in validateCreds) so OAuth connections get the same
  // non-blocking toast as credential submits instead of a full-page
  // end widget.
  const showInteropSuccessToast = useCallback(
    (args: {
      policyHolderId?: number;
      payer?: { id: number; name: string; logo_url: string } | null;
      email?: string;
    }) => {
      const payer = args.payer ?? {
        id: -1,
        name: 'Your carrier',
        logo_url: ''
      };
      addValidation({
        policyHolderId: args.policyHolderId ?? -1,
        // Unique per toast so concurrent / sequential interop successes
        // don't collide on the context's id-keyed dedupe.
        taskId: `interop-success-${payer.id}-${Date.now()}`,
        taskToken: '',
        payer,
        email: args.email ?? '',
        state: 'success',
        terminalConfirmed: true
      });
    },
    [addValidation]
  );

  const validateCreds = useCallback(
    (args: {
      params: Record<string, unknown>;
      /** Optional. The public custom-render docs show
       * `validateCreds({ params })` without a callback; default to a
       * no-op so existing `renderPayerForm={false}` integrations don't
       * crash when the credential submit returns an error. */
      errorCallBack?: (data: { errorMessage?: string }) => void;
      interopPhId?: number;
    }) => {
      const { params, interopPhId } = args;
      const errorCallBack = args.errorCallBack ?? (() => {});
      if (!state.streamUser || !state.streamEmployer) return;
      const body = enrollmentParams(
        params,
        state.streamUser,
        state.streamEmployer.id
      );
      props.donePostCredentials?.({ params });

      if (interopPhId) {
        // PAA (OAuth) popup flow just polled SUCCESS. In the default
        // non-blocking flow, mirror the credential-submit behavior: drop
        // a "Connected" toast into the floating panel and return the user
        // to the carrier picker so they can add another carrier — no
        // full-page end widget. We still fetch the PH to fire the legacy
        // doneEasyEnroll with an accurate payload (and to feed the legacy
        // submit-and-trust end widget when realTimeVerification is off).
        const interopPayer = state.streamPayer
          ? {
              id: state.streamPayer.id,
              name: state.streamPayer.name,
              logo_url: state.streamPayer.logo_url
            }
          : null;
        // Return step mirrors the credential-submit path: reconnecting an
        // existing PH in fix mode goes back to the fix-credentials list
        // (step 2); an add-new goes to the carrier picker (step 3).
        const interopReturnStep = inFixMode && state.policyHolderId ? 2 : 3;
        let fetchedPh: StreamPolicyHolder | null = null;
        getPolicyHolder({
          policyHolderId: interopPhId,
          email: state.streamUser.email,
          employerId: state.streamEmployer.id
        })
          .then((phData) => {
            fetchedPh = phData;
            // Fire the legacy terminal callback so integrations relying on
            // doneEasyEnroll keep getting a terminal event for PAA carriers.
            // Only in the non-blocking flow: with realTimeVerification off
            // the step-5 end widget (or its renderEndWidget: false effect)
            // fires it, and firing here too made it arrive twice.
            if (!useNonBlockingValidation) return;
            props.doneEasyEnroll?.({
              policyHolder: phData,
              payer: state.streamPayer,
              employer: state.streamEmployer,
              tenant: state.streamTenant,
              user: state.streamUser,
              credentialsValid: true,
              pending: false
            });
          })
          .catch(() => {
            // OAuth succeeded server-side but the post-success PH lookup
            // failed. Non-fatal — the upstream interop SUCCESS already
            // confirmed the link, so we still show the toast / end widget.
          })
          .finally(() => {
            if (!useNonBlockingValidation) {
              // Legacy submit-and-trust (realTimeVerification: false):
              // keep the full-page end widget.
              setState((prev) => ({
                ...prev,
                termsOfUse: false,
                taskId: null,
                taskToken: null,
                credentialsValid: true,
                policyHolderId: interopPhId,
                streamPolicyHolder: fetchedPh ?? prev.streamPolicyHolder,
                step: 5
              }));
              return;
            }
            showInteropSuccessToast({
              policyHolderId: interopPhId,
              payer: interopPayer,
              email: state.streamUser?.email
            });
            // Refresh the carrier list so the just-connected PH shows up on
            // the destination step instead of the stale init snapshot.
            refreshUserPolicyHolders()
              .then((user) => {
                setState((prev) => ({
                  ...prev,
                  termsOfUse: false,
                  taskId: null,
                  taskToken: null,
                  streamPayer: null,
                  policyHolderId: null,
                  streamPolicyHolder: null,
                  streamUser: user ?? prev.streamUser,
                  step: interopReturnStep
                }));
              })
              .catch(() => {
                setState((prev) => ({
                  ...prev,
                  termsOfUse: false,
                  taskId: null,
                  taskToken: null,
                  streamPayer: null,
                  policyHolderId: null,
                  streamPolicyHolder: null,
                  step: interopReturnStep
                }));
              });
          });
        return;
      }

      if (props.isDemo) {
        // Demo always lands on the success branch of FinishedEasyEnroll.
        // Without credentialsValid, the now-default realTimeVerification:true
        // path renders the failure branch because state.credentialsValid is
        // null. Pin true here so the demo widget reflects a clean run.
        setState((prev) => ({
          ...prev,
          termsOfUse: false,
          policyHolderId: state.policyHolderId,
          taskId: props.realTimeVerification ? 'DEMO' : null,
          credentialsValid: true,
          finishedEasyEnrollPending: false,
          step: 5
        }));
        return;
      }

      postCredentials({
        params: body,
        policyHolderId: state.policyHolderId,
        handleFormErrors: props.handleFormErrors
      }).then(({ taskId, taskToken, policyHolderId, errorMessage }) => {
        if (errorMessage) {
          errorCallBack({ errorMessage });
          return;
        }
        if (!state.streamUser || !state.streamEmployer || !policyHolderId)
          return;

        // Realtime / listening path: push the validation into the
        // floating panel and return the user to the picker step they
        // came from (Reconnect = step 2, Add new = step 3) so they can
        // start another validation in parallel. The floating panel +
        // the inline ActiveValidationsHero (2FA method picker / code
        // entry rendered inline in the hero card, no modal) own the
        // rest of the flow without taking over the screen.
        //
        // Gate on the presence of a live validation task
        // (taskId + taskToken), NOT on `useNonBlockingValidation`. A live
        // task means the backend is running an async credential
        // validation that MAY require 2FA — and a 2FA-pending connection
        // can never be "submit-and-trust finished" (the member must pick
        // a delivery method and enter a code, which only surfaces over the
        // SSE stream). Previously `realTimeVerification: false` skipped
        // this branch, fell straight to FinishedEasyEnroll, and never
        // opened the progress stream, so 2FA carriers dead-ended on a
        // false "Connected" screen. The realtime infra is now mounted
        // whenever there's an active validation (see the render block), so
        // the hero can surface the 2FA prompt even when the validation
        // UI was opted out of.
        if (taskId && taskToken && state.streamPayer) {
          addValidation({
            policyHolderId,
            taskId,
            taskToken,
            payer: {
              id: state.streamPayer.id,
              name: state.streamPayer.name,
              logo_url: state.streamPayer.logo_url
            },
            email: state.streamUser.email,
            state: 'pending'
          });
          // Refresh the user's PH list so the destination page
          // (FixCredentials / ChoosePayer) reflects the just-submitted
          // PH instead of the stale init-time snapshot. Without this,
          // a user who fixes their last broken PH lands on an empty
          // list and a hero — the hero is right but the missing list
          // entry feels like the SDK forgot what they just did.

          // Pick the return step from the flow the user actually came
          // from. In fix-credentials mode (derived from
          // connectAccessToken) the user can choose "Reconnect
          // existing" (state.PH set → return to step 2, the
          // fix-credentials list) OR "Add new carrier" (state.PH null
          // → return to step 3, the carrier picker, so they can chain
          // another add). Honoring just inFixMode without the
          // PH-set check would bounce "Add new" users back to the
          // FixCredentials list instead of the picker they expect.
          const returnStep = inFixMode && state.policyHolderId ? 2 : 3;
          // refreshUserPolicyHolders picks fix-credentials vs the
          // standard sdk init endpoint based on whether the SDK has a
          // connect access token; the previous unconditional
          // getFixCredentials call always hit the catch path in
          // standard enrollment mode and left a stale user list.
          refreshUserPolicyHolders()
            .then((user) => {
              setState((prev) => ({
                ...prev,
                termsOfUse: false,
                policyHolderId: null,
                streamPayer: null,
                streamPolicyHolder: null,
                taskId: null,
                taskToken: null,
                streamUser: user ?? prev.streamUser,
                step: returnStep
              }));
            })
            .catch(() => {
              // Refresh failure is non-fatal — fall back to the stale
              // user list so the user still gets a usable page.
              setState((prev) => ({
                ...prev,
                termsOfUse: false,
                policyHolderId: null,
                streamPayer: null,
                streamPolicyHolder: null,
                taskId: null,
                taskToken: null,
                step: returnStep
              }));
            });
          return;
        }

        // Legacy `realTimeVerification: false` / submit-and-trust path
        // → step 5 + FinishedEasyEnroll. Force credentialsValid=true
        // unconditionally to match the documented 0.7-era contract: the
        // user submitted creds, we accepted them, the async validation
        // task will refine login_problem later. Deriving credentialsValid
        // from the pre-refresh `login_problem` (which may still be the
        // stale broken value for a returning user) would surface the
        // invalid-credentials end widget for a flow that's supposed to
        // be submit-and-trust.
        getPolicyHolder({
          policyHolderId,
          email: state.streamUser.email,
          employerId: state.streamEmployer.id
        })
          .then((phData) => {
            setState((prev) => ({
              ...prev,
              termsOfUse: false,
              taskId: null,
              taskToken: null,
              credentialsValid: true,
              policyHolderId,
              streamPolicyHolder: phData,
              step: 5
            }));
          })
          .catch((err) => {
            // PH refresh failed after credential submit. Advance to
            // step 5 anyway (with credentialsValid optimistically true
            // since the post itself succeeded) so the user sees the end
            // widget instead of being stranded on the credential form
            // with no feedback. handleFormErrors gets the error so the
            // host page can log/notify.
            props.handleFormErrors?.(err);
            setState((prev) => ({
              ...prev,
              termsOfUse: false,
              taskId: null,
              taskToken: null,
              credentialsValid: true,
              policyHolderId,
              step: 5
            }));
          });
      });
    },
    [
      state.streamUser,
      state.streamEmployer,
      state.streamTenant,
      state.policyHolderId,
      state.streamPayer,
      props.donePostCredentials,
      props.handleFormErrors,
      props.doneEasyEnroll,
      props.realTimeVerification,
      props.isDemo,
      inFixMode,
      useNonBlockingValidation,
      addValidation,
      showInteropSuccessToast,
      refreshUserPolicyHolders
    ]
  );

  // The optional argument stays in the signature because headless
  // integrations receive this function (doneStep4 / doneCreatedForm)
  // and may pass their form values to it. It is ignored: the SDK
  // keeps no copy of credential form values.
  const toggleTermsOfUse = useCallback(
    (_ignoredFormData?: Record<string, unknown>) => {
      if (!state.terms) {
        if (!state.streamUser) return;
        // Open the overlay immediately. TermsOfUse renders a spinner
        // inside the Dialog while the terms are not loaded so the
        // user gets feedback without us flipping the wizard-level
        // `loading` flag (which would unmount the credential form
        // underneath the overlay and lose what the member typed).
        setState((prev) => withTermsOverlay(prev, true));
        getTerms({ email: state.streamUser.email })
          .then((terms) => {
            setState((prev) => ({ ...prev, terms }));
          })
          .catch(() => {
            // Close the overlay on fetch failure so the user isn't
            // stuck staring at a spinner that will never resolve.
            // They can re-trigger from the form.
            setState((prev) => withTermsOverlay(prev, false));
          });
      } else {
        setState((prev) => withTermsOverlay(prev, 'toggle'));
      }
    },
    [state.terms, state.streamUser]
  );

  // The init request takes a `restartFlow` argument instead of
  // reading it off state, so the value is current at call time.
  // (Reading it off state would close over the stale value at the
  // moment makeInitRequest was last reconstructed by useCallback,
  // which lags behind the setState call inside restartProcess.)
  const makeInitRequest = useCallback(
    (restartFlow = false) => {
      getSDK({
        employer: props.employer,
        user: props.user,
        isDemo: props.isDemo,
        doneGetSDK: props.doneGetSDK
      }).then(({ user, payers, tenant, employer, error }) => {
        if (error || !user || !payers || !tenant || !employer) {
          setStepConfigError(
            (error as { message?: string })?.message || 'Initialization failed'
          );
          return;
        }
        setState((prev) => ({
          ...prev,
          streamUser: user,
          streamPayers: payers,
          streamTenant: tenant,
          streamEmployer: employer,
          error: null
        }));

        // Resume hint: if any of the user's PHs has an in-flight
        // validation task (server-side Redis pointer is still active),
        // the user serializer attached task_id + task_token. Push them
        // into the floating panel so the user sees what's still running
        // without hijacking the wizard. The user lands on whatever
        // step makes sense (ChoosePayer / FixCredentials) and the
        // floating panel + inline ActiveValidationsHero (2FA method
        // picker / code entry, no modal) handle the in-flight work in
        // parallel.
        //
        // Resume regardless of `useNonBlockingValidation`. A
        // member who reloads the page mid-2FA (even with the validation
        // UI opted out) must be able to re-enter the still-live task and
        // finish the code entry; the realtime infra mounts whenever an
        // active validation exists (see the render block).
        if (!restartFlow) {
          for (const ph of user.policy_holders || []) {
            if (!ph.task_id || !ph.task_token) continue;
            const matchingPayer = payers.find((p) => p.id === ph.payer_id);
            if (!matchingPayer) continue;
            addValidation({
              policyHolderId: ph.id,
              taskId: ph.task_id,
              taskToken: ph.task_token,
              payer: {
                id: matchingPayer.id,
                name: matchingPayer.name,
                logo_url: matchingPayer.logo_url
              },
              email: user.email,
              state: 'pending'
            });
          }
        }

        if (props.forceEndStep && !restartFlow) {
          // The boolean form (`forceEndStep: true` legacy 0.7.x signature)
          // and the explicit-step number form are both supported. Truthy
          // boolean collapses to step 5 (FinishedEasyEnroll). For a number,
          // honor the requested step ONLY if it maps to a known wizard
          // step AND that step can render off cold-init state. Step 4
          // (EnterCredentials) requires `state.streamPayer` which this
          // branch doesn't have, so it falls through to "Failed to find
          // an associated step." Exclude 4 from the allowed targets
          // and clamp to 5; the customer should route to step 4 via the
          // ChoosePayer flow, not via forceEndStep.
          const FORCE_END_TARGETS = new Set([1, 2, 3, 5]);
          const target =
            typeof props.forceEndStep === 'number' &&
            FORCE_END_TARGETS.has(props.forceEndStep)
              ? props.forceEndStep
              : 5;
          setState((prev) => ({
            ...prev,
            loading: false,
            step: target,
            credentialsValid: true
          }));
          return;
        }
        if (props.interopReturn && !restartFlow) {
          // The single-page PAA OAuth redirect just returned (sdk-core set
          // this from `?forceTPAStreamSdkEnd=1`). In the default
          // non-blocking flow, surface a "Connected" toast and land on the
          // carrier picker (step 3) so the user can add another carrier —
          // not the legacy full-page end widget. The just-connected PH
          // shows up in the picker's used-carriers via the validations
          // effect's user refresh. When non-blocking is disabled
          // (realTimeVerification: false) there's no panel to host the
          // toast, so fall back to the end widget.
          if (useNonBlockingValidation) {
            showInteropSuccessToast({
              payer: props.interopReturnPayer ?? null,
              email: user.email
            });
            setState((prev) => ({
              ...prev,
              loading: false,
              step: 3,
              termsOfUse: false,
              streamPayer: null,
              policyHolderId: null,
              streamPolicyHolder: null
            }));
          } else {
            setState((prev) => ({
              ...prev,
              loading: false,
              step: 5,
              credentialsValid: true
            }));
          }
          return;
        }
        if (inFixMode) {
          // Member-portal flow: customer minted a connectAccessToken
          // at init, which gates `/sdk-api/fix-credentials`. Start at
          // step 1 (SelectEnrollProcess) so the user can choose
          // "Reconnect existing" (fix-credentials list) or "Add new
          // carrier" (choose-payer). The legacy mismatch error path
          // that used to live here (`fixCredentials: true` without
          // connectAccessToken) is gone now that fix-credentials is
          // derived from token presence; passing the legacy flag
          // without a token just lands you in the standard flow.
          setState((prev) => ({
            ...prev,
            loading: false,
            step: 1,
            termsOfUse: false,
            streamPayer: null,
            policyHolderId: null,
            streamPolicyHolder: null
          }));
          return;
        }
        if (payers.length === 1) {
          // Inline the step-4 transition rather than going through
          // setStep4. setStep4's useCallback closes over state.streamUser
          // / state.streamEmployer, which are still null at the time
          // this callback was created (the previous setState merging
          // them in hasn't flushed yet). Going through setStep4 here
          // hits its `!state.streamUser || !state.streamEmployer`
          // early-return and the loading screen sticks forever for
          // single-payer employers.
          //
          // BUT: EnterCredentials needs the full payer payload
          // (onboard_form, supports_interoperability_apis, etc.) which
          // the init-response payer doesn't carry. Fetch via getPayer
          // first, mirror the multi-payer path through setStep4 —
          // including the PAA single-page `referer` so the backend
          // generates an authorization URL with the return-to-end-widget
          // redirect context. Without this the single-page PAA flow
          // can't resume correctly after carrier auth for one-payer
          // employers.
          const singlePayerUsePAASingle =
            props.resolvedPAASingle ??
            props.enablePatientAccessAPISinglePage ??
            props.enableInteropSinglePage;
          const singlePayerReferer = singlePayerUsePAASingle
            ? props.webViewDelegation
              ? 'sdk_interop_done_delegation'
              : window.location.origin +
                window.location.pathname +
                window.location.search +
                (window.location.search
                  ? '&forceTPAStreamSdkEnd=1'
                  : '?forceTPAStreamSdkEnd=1')
            : undefined;
          getPayer({
            payerId: payers[0]!.id,
            employerId: employer.id,
            email: user.email,
            referer: singlePayerReferer
          })
            .then((payerResponse) => {
              setState((prev) => ({
                ...prev,
                loading: false,
                streamUser: user,
                streamPayers: payers,
                streamTenant: tenant,
                streamEmployer: employer,
                streamPayer: payerResponse,
                termsOfUse: false,
                step: 4,
                taskId: null
              }));
            })
            .catch(() => {
              setStepConfigError(
                "Couldn't load carrier configuration. Please reload."
              );
            });
        } else {
          setState((prev) => ({
            ...prev,
            loading: false,
            step: 3,
            termsOfUse: false,
            streamPayer: null,
            policyHolderId: null
          }));
        }
      });
    },
    [
      props.employer,
      props.user,
      props.isDemo,
      props.doneGetSDK,
      props.forceEndStep,
      props.interopReturn,
      props.interopReturnPayer,
      inFixMode,
      useNonBlockingValidation,
      addValidation,
      showInteropSuccessToast,
      setStep4,
      setStepConfigError
    ]
  );

  // restartProcess is defined AFTER makeInitRequest so it can call it.
  // Resetting state alone wouldn't be enough — the initial useEffect
  // is empty-deps and only fires once, so the controller would sit on
  // `loading: true` forever without a manual re-fire here.
  const restartProcess = useCallback(() => {
    setState(defaultState);
    makeInitRequest(true);
  }, [makeInitRequest]);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    makeInitRequest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ----------------------------------------------------------------
  //     Headless callbacks: doneStep3, doneStep4, doneEasyEnroll
  // ----------------------------------------------------------------
  // With renderChoosePayer / renderPayerForm / renderEndWidget set to
  // false, the integrator builds its own UI from these callbacks. They
  // used to be called from the render helpers, so every re-render (a
  // live-validation update, the terms overlay opening) called them
  // again and the integrator remounted its picker or form. They now
  // fire from layout effects (right after the commit that shows the
  // step, before paint): once per entry into the step, and for step 4
  // once per carrier. doneStep3 also re-fires when its data changes by
  // value (see below). doneStep4 does not need to: its payer, tenant
  // and email are only set on entering step 4. The headless
  // doneEasyEnroll must not: it is the one terminal event per
  // completed enrollment, so it never repeats, even if a background
  // refresh replaces the user object while step 5 shows. The entry gates keep React StrictMode's double effect run
  // from firing twice.
  //
  // The functions handed to the integrator are stable wrappers that
  // call the latest closure, so one captured at step entry still acts
  // on current state (toggleTermsOfUse after the terms have loaded,
  // validateCreds after the form data changed).
  const latest = useRef({
    setStep3,
    setStep4,
    validateCreds,
    toggleTermsOfUse,
    restartProcess
  });
  useLayoutEffect(() => {
    latest.current = {
      setStep3,
      setStep4,
      validateCreds,
      toggleTermsOfUse,
      restartProcess
    };
  });
  const [headless] = useState(() => ({
    setStep3: () => latest.current.setStep3(),
    setStep4: (args: Parameters<typeof setStep4>[0]) =>
      latest.current.setStep4(args),
    validateCreds: (args: Parameters<typeof validateCreds>[0]) =>
      latest.current.validateCreds(args),
    toggleTermsOfUse: (formData?: Record<string, unknown>) =>
      latest.current.toggleTermsOfUse(formData),
    restartProcess: () => latest.current.restartProcess(),
    step3Gate: createEntryGate(),
    step4Gate: createEntryGate(),
    step5Gate: createEntryGate()
  }));

  const onStep = (step: number) => !state.loading && state.step === step;

  // doneStep3 also re-fires, while the member stays on the picker,
  // when the data it hands over changes BY VALUE. The common case: a
  // validation finishes in the background, the user refetch adds the
  // carrier to usedPayers, and the integrator's own picker must show
  // it. A refetch that returns equal data gets a new object identity
  // but the same valueKey, so it does not re-fire.
  const step3Data = useMemo(() => {
    if (!state.streamUser || !state.streamPayers || !state.streamEmployer) {
      return null;
    }
    const data = {
      usedPayers: state.streamUser.policy_holders.map((ph) => ph.payer_id),
      dropDown: state.streamEmployer.show_all_payers_in_easy_enroll,
      streamPayers: state.streamPayers,
      streamEmployer: state.streamEmployer
    };
    return { data, key: valueKey(data) };
  }, [state.streamUser, state.streamPayers, state.streamEmployer]);
  const headlessStep3Key =
    props.renderChoosePayer === false && onStep(3) && step3Data
      ? `step3:${step3Data.key}`
      : null;
  useLayoutEffect(() => {
    if (!headless.step3Gate(headlessStep3Key)) return;
    if (!step3Data) return;
    props.doneStep3?.({ choosePayer: headless.setStep4, ...step3Data.data });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headlessStep3Key]);

  const headlessStep4Key =
    props.renderPayerForm === false &&
    onStep(4) &&
    state.streamPayer &&
    state.streamTenant
      ? `step4:${state.streamPayer.id}`
      : null;
  useLayoutEffect(() => {
    if (!headless.step4Gate(headlessStep4Key)) return;
    if (!state.streamPayer || !state.streamTenant) return;
    props.doneStep4?.({
      streamPayer: state.streamPayer,
      formJsonSchema: state.streamPayer.onboard_form,
      tenantTerms: state.streamTenant.terms_of_use,
      streamTenant: state.streamTenant,
      // Back-compat with 0.7.7 which surfaced `logoUrl` as a
      // top-level convenience field sourced from the *tenant* logo
      // (the deleted 0.7.7 test asserted logoUrl === tenant.logo_url).
      // Custom render-prop integrators that read it for tenant
      // branding keep working.
      logoUrl:
        (state.streamTenant as { logo_url?: string } | null)?.logo_url ?? null,
      toggleTermsOfUse: headless.toggleTermsOfUse,
      returnToChoosePayer: headless.setStep3,
      validateCreds: headless.validateCreds,
      email: state.streamUser?.email
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headlessStep4Key]);

  const headlessStep5Key =
    props.renderEndWidget === false &&
    onStep(5) &&
    state.streamTenant &&
    state.streamUser &&
    state.streamEmployer
      ? 'step5'
      : null;
  useLayoutEffect(() => {
    if (!headless.step5Gate(headlessStep5Key)) return;
    // `credValid` is the canonical success/failure signal that the
    // end widget + this callback both branch on. With
    // realTimeVerification disabled the SDK trusts the submit
    // unconditionally (legacy 0.7-era submit-and-trust path).
    const credValid = props.realTimeVerification
      ? state.credentialsValid
      : true;
    const payer = state.streamPayer;
    props.doneEasyEnroll?.({
      tenant: state.streamTenant,
      payer,
      user: state.streamUser,
      policyHolder: state.streamPolicyHolder,
      employer: state.streamEmployer,
      credentialsValid: credValid,
      pending: state.finishedEasyEnrollPending,
      endingMessage: null,
      returnFlowFunction: credValid
        ? headless.restartProcess
        : () => headless.setStep4({ payer: payer || undefined })
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headlessStep5Key]);

  // ----------------------------------------------------------------
  //                       Step render helpers
  // ----------------------------------------------------------------
  // Each `renderStepN_*` returns the JSX for one wizard step. They
  // close over `state`, `props`, the `setStepN` transition callbacks,
  // `validateCreds`, `toggleTermsOfUse`, `restartProcess`, and
  // `inFixMode` — all defined above. Splitting the old 200-line
  // renderWizard if-ladder into one helper per step lets future
  // readers grep "renderStep4" to find the credentials-form branch
  // instead of counting `if (state.step === N)` blocks.
  //
  // Step mapping (recap):
  //   loading   - generic "Loading…" card while init request is in flight
  //   step  -1  - configuration error (init failed, bad token, etc.)
  //   step   1  - SelectEnrollProcess (member-portal mode entry: fix
  //               existing creds vs. add new carrier)
  //   step   2  - FixCredentials tile list (member-portal mode)
  //   step   3  - ChoosePayer tile picker (standard flow OR add-new
  //               from member-portal mode)
  //   step   4  - EnterCredentials form (OR InteroperabilityPayerForm
  //               for PAA-routed payers)
  //   step   5  - FinishedEasyEnroll end widget (success / failure
  //               terminal screen)
  //   unknown   - fallback card; should never render in practice

  const renderLoadingCard = () => (
    <Card>
      <Stack gap="md" align="center">
        <SpinnerIcon className="tpa-w-8 tpa-h-8 tpa-text-primary-600" />
        <Text color="muted" size="sm">
          Loading…
        </Text>
      </Stack>
    </Card>
  );

  const renderConfigError = () => (
    <Card>
      <Alert variant="danger" title="Configuration error">
        {state.error || 'Please contact the site host.'}
      </Alert>
    </Card>
  );

  const renderStep1_SelectEnrollProcess = () => {
    // Recomputed on every render: the post-validation refetch replaces
    // state.streamUser, so the pill tracks the live count for free.
    const attention = attentionSummary(state.streamUser?.policy_holders);
    return (
      <SelectEnrollProcess
        doneStep1={props.doneStep1}
        setFixCredentials={setStep2}
        setChoosePayer={setStep3}
        attentionCount={attention.count}
        attentionSeverity={attention.severity}
      />
    );
  };

  const renderStep2_FixCredentials = () => {
    if (!state.streamUser || !state.streamPayers) return null;
    return (
      <FixCredentials
        doneStep2={props.doneStep2}
        streamUser={state.streamUser}
        streamPayers={state.streamPayers}
        choosePolicyHolder={setStep4}
        returnSelectEnrollProcess={inFixMode && setStep1}
      />
    );
  };

  const renderStep3_ChoosePayer = () => {
    if (!state.streamUser || !state.streamPayers || !state.streamEmployer) {
      return null;
    }
    if (props.renderChoosePayer === false) {
      // Custom-render path: the integrator drives the picker UI from
      // the doneStep3 callback (fired by the headless effect above).
      // We return an empty div so the surrounding layout still has a
      // node.
      return <div />;
    }
    return (
      <ChoosePayer
        streamPayers={state.streamPayers}
        streamEmployer={state.streamEmployer}
        usedPayers={state.streamUser.policy_holders.map((ph) => ph.payer_id)}
        choosePayer={(args) =>
          setStep4({ payer: args.payer, dependent: !!args.dependent })
        }
        returnSelectEnrollProcess={inFixMode && setStep1}
        doneStep3={props.doneStep3}
        dropDown={state.streamEmployer.show_all_payers_in_easy_enroll}
        isDemo={!!props.isDemo}
      />
    );
  };

  const renderStep4_EnterCredentials = () => {
    if (!state.streamPayer || !state.streamTenant) return null;

    // Shared overlay node — rendered in BOTH the custom-render and
    // default-render branches so a custom form calling
    // toggleTermsOfUse() always gets the modal mounted on top.
    const termsOverlay = (
      <TermsOfUse
        open={state.termsOfUse}
        terms={state.terms}
        onClose={() => toggleTermsOfUse()}
        doneTermsOfService={props.doneTermsOfService}
      />
    );

    if (props.renderPayerForm === false) {
      // Custom-render path: the integrator drives the credentials
      // form from the doneStep4 callback (fired by the headless effect
      // above). We still mount TermsOfUse so toggleTermsOfUse() in the
      // integrator's callback renders the modal as the public docs
      // document.
      return termsOverlay;
    }
    // Default: render the credentials form with the terms overlay
    // portaled on top. EnterCredentials stays mounted underneath so
    // form state survives the round trip; it is the only place the
    // typed values (password included) live. The key gives each
    // carrier and policy holder its own form instance, so typed values
    // can never carry over to another carrier. Factored into a helper
    // so the PolicyHolderDetail gate (below) can reveal the same form
    // with its back button rewired to the status view instead of the
    // carrier list.
    const renderCredentialsForm = (
      returnToStep2: false | (() => void),
      returnToStep3: false | (() => void)
    ) => (
      <>
        <EnterCredentials
          key={credentialsFormKey(state.streamPayer!.id, state.policyHolderId)}
          streamPayer={state.streamPayer!}
          streamPolicyHolder={state.streamPolicyHolder}
          tenantTerms={state.streamTenant!.terms_of_use}
          email={state.streamUser?.email || ''}
          streamTenant={state.streamTenant!}
          toggleTermsOfUse={toggleTermsOfUse}
          enableInterop={props.enableInterop}
          enableInteropSinglePage={props.enableInteropSinglePage}
          enablePatientAccessAPI={props.enablePatientAccessAPI}
          enablePatientAccessAPISinglePage={
            props.enablePatientAccessAPISinglePage
          }
          includePayerBlogs={props.includePayerBlogs}
          userAddedUISchema={props.userSchema}
          returnToStep3={returnToStep3}
          returnToStep2={returnToStep2}
          validateCreds={validateCreds}
          doneStep4={props.doneStep4}
          donePopUp={props.donePopUp}
        />
        {termsOverlay}
      </>
    );

    const defaultReturnToStep3 =
      state.streamPayers &&
      state.streamPayers.length > 1 &&
      state.policyHolderId === null
        ? setStep3
        : false;
    const defaultReturnToStep2 =
      inFixMode && state.policyHolderId !== null ? setStep2 : false;

    // Status-first gate: when the user opened an EXISTING policy holder
    // from the fix-credentials list, show its connection status (and a
    // claim-sync summary) before the credential form. A healthy PH keeps
    // its username/password hidden behind an explicit "Update sign-in
    // info" action; a broken PH drops straight into the form. Adding a
    // NEW carrier (no streamPolicyHolder) skips the gate entirely.
    if (state.streamPolicyHolder) {
      const usePAA =
        !!(props.enablePatientAccessAPI ?? props.enableInterop) ||
        !!(
          props.enablePatientAccessAPISinglePage ??
          props.enableInteropSinglePage
        );
      const isInterop =
        usePAA && !!state.streamPayer.supports_interoperability_apis;
      const returnToList = inFixMode ? setStep2 : setStep3;
      return (
        <PolicyHolderDetail
          // Remount on a different PH so editing/summary state never
          // carries over from a previously-opened carrier (the internal
          // state is seeded from props at mount only).
          key={state.streamPolicyHolder.id}
          policyHolder={state.streamPolicyHolder}
          streamPayer={state.streamPayer}
          email={state.streamUser?.email || ''}
          employerId={state.streamEmployer?.id ?? 0}
          isInterop={isInterop}
          returnToList={returnToList}
          renderEditForm={(onBack) => renderCredentialsForm(onBack, false)}
        />
      );
    }

    return renderCredentialsForm(defaultReturnToStep2, defaultReturnToStep3);
  };

  const renderStep5_FinishedEasyEnroll = () => {
    // The realtime / 2FA inline branches that used to live in step 5
    // are gone — non-blocking validation is the only path now and is
    // rendered by ActiveValidationsHero (mounted at the SDK root) +
    // ActiveValidationsPanel (corner). Step 5 is the end widget only.
    if (!state.streamTenant || !state.streamUser || !state.streamEmployer) {
      return null;
    }
    // `credValid` is the canonical success/failure signal that the
    // end widget + the renderEndWidget=false callback both branch on.
    // With realTimeVerification disabled the SDK trusts the submit
    // unconditionally (legacy 0.7-era submit-and-trust path).
    const credValid = props.realTimeVerification
      ? state.credentialsValid
      : true;
    const returnFn = credValid
      ? restartProcess
      : () => setStep4({ payer: state.streamPayer || undefined });

    if (props.renderEndWidget === false) {
      // Custom-render path: integrator drives the end screen from
      // the doneEasyEnroll callback (fired by the headless effect
      // above). We return an empty div so the surrounding fragment
      // still has a node.
      return <div />;
    }
    return (
      <FinishedEasyEnroll
        tenant={state.streamTenant}
        payer={state.streamPayer}
        user={state.streamUser}
        policyHolder={state.streamPolicyHolder}
        employer={state.streamEmployer}
        credentialsValid={credValid}
        pending={state.finishedEasyEnrollPending}
        endingMessage={null}
        returnToPage={returnFn}
        doneEasyEnroll={props.doneEasyEnroll}
      />
    );
  };

  const renderUnknownStep = () => (
    <Card>
      <Title order={3}>Failed to find an associated step</Title>
    </Card>
  );

  // The wizard step rendering is wrapped at the bottom in a fragment
  // alongside <ActiveValidationsPanel /> + <ValidationStreamRunner />.
  // Each renderStepN_* helper can return `null` when its required
  // state is missing (mid-flight data refresh, etc.); the `??`
  // fallback keeps the original behavior of dropping into the
  // "Failed to find an associated step" card so the UI never blanks.
  const renderWizard = () => {
    if (state.loading) return renderLoadingCard();
    if (state.step === -1) return renderConfigError();
    let rendered: ReactNode = null;
    if (state.step === 1) rendered = renderStep1_SelectEnrollProcess();
    else if (state.step === 2) rendered = renderStep2_FixCredentials();
    else if (state.step === 3) rendered = renderStep3_ChoosePayer();
    else if (state.step === 4) rendered = renderStep4_EnterCredentials();
    else if (state.step === 5) rendered = renderStep5_FinishedEasyEnroll();
    return rendered ?? renderUnknownStep();
  };

  // Mount the realtime infra when the non-blocking flow is on OR there's
  // an active validation in flight. The second clause is the 2FA fix:
  // even with `realTimeVerification: false`, a submitted credential can
  // spawn a live validation task that needs 2FA, and the only way the
  // member can complete it is the SSE-driven hero. Without mounting the
  // runner the stream never opens (the carrier 2FA prompt times out
  // unanswered) and without the hero there's nowhere to pick a method /
  // enter the code. Gating on active validations keeps first-time,
  // never-submitted realTimeVerification:false users exactly as before
  // (no validation chrome) while making 2FA actually reachable for them.
  const showValidationUi = useNonBlockingValidation || validations.length > 0;

  return (
    // `Stack gap="lg"` rather than a bare fragment: `.tpa-sdk-root` is a
    // plain block wrapper, so the hero and the wizard used to sit flush
    // against each other. After a validation finishes and the member
    // lands back on ChoosePayer ("Add another carrier") or
    // FixCredentials, that put the wizard's <BackButton /> directly
    // beneath the hero's "Connected!" carrier tile with no breathing
    // room. `lg` matches the step-level spacing the wizard steps
    // already use internally. The other children cost nothing here:
    // <ValidationStreamRunner /> always renders null, the hero and
    // <ActiveValidationsPanel /> render null while there are no
    // validations, and the panel is absolutely positioned when it does
    // render — so flex gap only ever materializes between the hero and
    // the wizard, which is the one seam that needed it.
    <Stack gap="lg">
      {/* Hero mounted at SDK level so a validation hitting 2FA while
          the user is on SelectEnrollProcess / EnterCredentials /
          FinishedEasyEnroll still gets actionable UI. Previously the
          hero was inline-mounted in ChoosePayer / FixCredentials only,
          which left those other steps with a status-only panel and no
          way to enter the code. */}
      {showValidationUi && <ActiveValidationsHero />}
      {renderWizard()}
      {showValidationUi && state.streamUser && state.streamEmployer && (
        <ValidationStreamRunner
          email={state.streamUser.email}
          employerId={state.streamEmployer.id}
          onTerminal={(terminal) => {
            // Bridge to the 0.7-era doneEasyEnroll shape. Payload
            // mirrors the documented `{ employer, payer, tenant,
            // policyHolder, user, endingMessage, pending }` callback
            // surface from docs/client-usage.md so custom end-widget
            // code reading `payer.logo_url` etc. keeps working under
            // the default non-blocking flow. Without this, customers
            // relying on doneEasyEnroll for terminal notification
            // would silently stop receiving callbacks.
            props.doneEasyEnroll?.({
              policyHolder: {
                policy_holder_id: terminal.policyHolderId,
                payer_id: terminal.payerId,
                login_problem: terminal.loginProblem,
                login_needs_correction: !terminal.credentialsValid,
                login_correction_message: terminal.loginCorrectionMessage
              },
              payer: terminal.payer,
              employer: state.streamEmployer,
              tenant: state.streamTenant,
              user: state.streamUser,
              // Mirror the top-level `credentialsValid` field the
              // built-in end widget and the renderEndWidget={false}
              // callback path pass through. Integrations branching on
              // the final result get a consistent shape regardless of
              // whether they took the SSE non-blocking path or the
              // legacy submit-and-trust path.
              credentialsValid: terminal.credentialsValid,
              endingMessage: terminal.loginCorrectionMessage,
              pending: false
            });
          }}
        />
      )}
      {showValidationUi && <ActiveValidationsPanel />}
    </Stack>
  );
};
