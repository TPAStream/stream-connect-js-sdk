import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { StreamPayer, StreamPolicyHolder, StreamTenant } from '../types';
import { Alert } from '../ui/Alert';
import { BackButton } from '../ui/BackButton';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Checkbox } from '../ui/Checkbox';
import { PasswordInput } from '../ui/PasswordInput';
import { Stack } from '../ui/Stack';
import { TextInput } from '../ui/TextInput';
import { Text } from '../ui/Title';
import { InteroperabilityPayerForm } from './InteroperabilityPayerForm';
import { PayerInfo } from './PayerInfo';
import {
  type CredentialsFormState,
  type CredentialsRules,
  type FieldKind,
  type FormValues,
  applyFieldChange,
  buildCredentialParams,
  consentRules,
  firstFocusableError,
  initialCredentialValues,
  propertyToRule,
  renderedFields,
  validateCredentials,
  withFieldDefaults
} from './credentialsResolver';

interface EnterCredentialsProps {
  streamPayer: StreamPayer;
  streamPolicyHolder: StreamPolicyHolder | null;
  streamTenant: StreamTenant;
  tenantTerms: string | null;
  email: string;
  /** Opens the Terms of Use dialog. The SDK's toggle still accepts an
   * argument for older headless integrations, but ignores it; this
   * form never passes its values. */
  toggleTermsOfUse: (formData?: Record<string, unknown>) => void;
  enableInterop?: boolean;
  enableInteropSinglePage?: boolean;
  enablePatientAccessAPI?: boolean;
  enablePatientAccessAPISinglePage?: boolean;
  includePayerBlogs?: boolean;
  /** Customer-side UI schema overrides. The 0.7.x SDK forwarded this
   * to react-jsonschema-form, which had its own UI-schema language.
   * 0.8 renders its own form; rjsf is gone. Any top-level
   * key/value pairs the customer sets here are folded into the
   * submission payload as extra fields (matching the most common
   * 0.7.x usage: injecting tenant-specific identifiers). A console
   * warning fires once per mount so integrators relying on rjsf
   * UI-schema rendering know their override won't paint controls. */
  userAddedUISchema?: Record<string, unknown>;
  returnToStep3?: false | (() => void);
  returnToStep2?: false | (() => void);
  validateCreds: (args: {
    params: Record<string, unknown>;
    errorCallBack: (data: { errorMessage?: string }) => void;
  }) => void;
  doneStep4?: (data?: unknown) => void;
  donePopUp?: () => void;
}

// Browsers and password managers must not fill the login saved for the
// host site (the SDK runs inside the customer's page) into the carrier
// username and password fields. `autoComplete="off"` covers most
// browsers; the data-* attributes are the opt-outs that 1Password,
// LastPass, Bitwarden and Dashlane read. Same pattern as Combobox.
// `new-password` is deliberately not used: Chrome would then offer to
// generate a password, which is wrong for an existing carrier login.
const NO_SAVED_LOGIN = {
  autoComplete: 'off',
  'data-1p-ignore': 'true',
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other'
} as const;

interface FormState {
  fields: Array<{
    key: string;
    title: string;
    type: 'text' | 'password' | 'select' | 'checkbox' | 'date';
    options?: string[];
    placeholder?: string;
  }>;
  rules: CredentialsRules;
}

const buildFormFromOnboardSchema = (payer: StreamPayer): FormState => {
  const schemaObj = payer.onboard_form?.schema as
    | { properties?: Record<string, unknown>; required?: string[] }
    | undefined;
  const properties = schemaObj?.properties || {};
  // Standard JSON Schema puts required field names in a top-level
  // `required: [...]` array. rjsf also allows `required: true` on
  // individual property objects (non-standard). Honor BOTH so existing
  // carrier schemas authored under either convention keep validating
  // required fields in 0.8.
  const schemaRequired = Array.isArray(schemaObj?.required)
    ? new Set(schemaObj.required)
    : new Set<string>();
  const requiredKeys = new Set<string>();
  const rules: CredentialsRules = {};
  const fields: FormState['fields'] = [];

  for (const [key, prop] of Object.entries(properties)) {
    // biome-ignore lint/suspicious/noExplicitAny: property is dynamic
    const p = prop as any;
    const isRequired =
      schemaRequired.has(key) ||
      (p?.required !== undefined ? !!p.required : false);
    if (isRequired) requiredKeys.add(key);
    rules[key] = propertyToRule(p, isRequired);

    let type: FormState['fields'][number]['type'] = 'text';
    if (p?.format === 'password' || key.toLowerCase().includes('password')) {
      type = 'password';
    } else if (p?.enum && Array.isArray(p.enum)) {
      type = 'select';
    } else if (p?.type === 'boolean') {
      type = 'checkbox';
    } else if (p?.format === 'date') {
      // Carrier schemas emit `{type: 'string', format: 'date'}` for DOB
      // fields (Medical Mutual, SimplePay Health). Render a native date
      // input so the submitted value is always ISO `YYYY-MM-DD`, which
      // is the only format the backend's WTForms DateField parses. As a
      // free-text box the member has to guess the format, and every
      // guess but ISO is rejected server-side with a 422.
      type = 'date';
    }

    fields.push({
      key,
      title: p?.title || key,
      type,
      options: type === 'select' ? p.enum : undefined
    });
  }

  // Honor `ui:order` from the carrier's onboard_ui_schema (rjsf
  // convention; backend forms ship this — see e.g. stream/forms/kaiser.py
  // `"ui:order": ["username", "password", "*"]`). The `*` is a wildcard
  // for "any field not explicitly listed, in their existing order."
  // Without this sort, fields render in JSON-deserialization order,
  // which puts password before username on most carriers.
  const uiOrder = payer.onboard_ui_schema?.['ui:order'];
  if (uiOrder && uiOrder.length > 0) {
    const explicit = uiOrder.filter((k): k is string => k !== '*');
    const wildcardIdx = uiOrder.indexOf('*');
    const explicitSet = new Set(explicit);
    const explicitFields = explicit
      .map((k) => fields.find((f) => f.key === k))
      .filter((f): f is FormState['fields'][number] => !!f);
    const remaining = fields.filter((f) => !explicitSet.has(f.key));
    if (wildcardIdx === -1) {
      // No wildcard — explicit fields first, anything else trailing.
      fields.length = 0;
      fields.push(...explicitFields, ...remaining);
    } else {
      // Wildcard slot exists — splice remaining fields where it sits.
      const before = explicit.slice(0, wildcardIdx);
      const after = explicit.slice(wildcardIdx);
      const beforeFields = before
        .map((k) => fields.find((f) => f.key === k))
        .filter((f): f is FormState['fields'][number] => !!f);
      const afterFields = after
        .map((k) => fields.find((f) => f.key === k))
        .filter((f): f is FormState['fields'][number] => !!f);
      fields.length = 0;
      fields.push(...beforeFields, ...remaining, ...afterFields);
    }
  }

  // Mandatory terms & tenant-acknowledgement fields the legacy SDK
  // injected via AdditionalSchema(). They override a carrier property
  // of the same name, as the zod schema used to.
  Object.assign(rules, consentRules);

  return { fields, rules };
};

export const EnterCredentials = (props: EnterCredentialsProps) => {
  const {
    streamPayer,
    streamPolicyHolder,
    streamTenant,
    tenantTerms,
    enableInterop,
    enableInteropSinglePage,
    enablePatientAccessAPI,
    enablePatientAccessAPISinglePage,
    includePayerBlogs,
    returnToStep3,
    returnToStep2,
    donePopUp
  } = props;

  const usePAASingle =
    enablePatientAccessAPISinglePage ?? enableInteropSinglePage;
  // PAA is enabled if EITHER the base flag is truthy OR the single-page
  // flag is truthy. Plain truthiness OR (not `??`) here is intentional:
  // a `??` chain short-circuits on `enablePatientAccessAPI: false` and
  // never checks single-page, so passing `false` for the base flag
  // would block single-page from enabling PAA. The docs say single-page
  // can be passed instead of base, so it should always win when truthy.
  const usePAA = !!(enablePatientAccessAPI ?? enableInterop) || !!usePAASingle;

  // One-time warning: rjsf-shaped UI overrides won't render in 0.8.
  // Plain key/value pairs still fold into the submission payload.
  const warnedAboutUserSchema = useRef(false);
  if (
    props.userAddedUISchema &&
    Object.keys(props.userAddedUISchema).length > 0 &&
    !warnedAboutUserSchema.current
  ) {
    warnedAboutUserSchema.current = true;
    console.warn(
      '[stream-connect-sdk] `userSchema` is forwarded into the submission payload but no longer drives form rendering (rjsf was removed in 0.8). If you depended on UI-schema-driven extra fields, file an issue.'
    );
  }

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Build the form state once per streamPayer.
  const formState = streamPayer?.onboard_form
    ? buildFormFromOnboardSchema(streamPayer)
    : null;

  const suggestedUsername = streamPolicyHolder?.username || '';

  // The fields the credentials form puts on screen this render (none
  // when the PAA form or the "unavailable" alert renders instead).
  const shownFields =
    formState && !(usePAA && streamPayer?.supports_interoperability_apis)
      ? renderedFields(formState.fields)
      : [];

  // Form values, the password included, live only in this component's
  // state, so they are gone when it unmounts. The Terms of Use dialog
  // opens on top of this form without unmounting it, so the values
  // survive that round trip without being copied anywhere. The SDK
  // keys this component by carrier and policy holder
  // (credentialsFormKey), so another carrier always starts empty.
  const [form, setForm] = useState<CredentialsFormState>(() => ({
    values: withFieldDefaults(
      initialCredentialValues(suggestedUsername),
      shownFields
    ),
    errors: {},
    submitted: false
  }));
  const errors = form.errors;

  // Every field that has been on screen, in the order it first
  // appeared. A field keeps its value after it leaves the screen.
  const registered = useRef(new Map<string, FieldKind>());
  for (const [key, kind] of shownFields) {
    if (!registered.current.has(key)) registered.current.set(key, kind);
  }
  // The typed inputs, for focusing the first invalid one on submit.
  const inputRefs = useRef<
    Record<string, HTMLInputElement | HTMLSelectElement | null>
  >({});

  const getValues = (): FormValues => ({
    ...withFieldDefaults(form.values, registered.current)
  });

  const changeField = (key: string, value: unknown) =>
    setForm((prev) =>
      applyFieldChange(prev, key, value, formState?.rules ?? {})
    );

  // Typed inputs are uncontrolled: the browser owns what is displayed,
  // and each change or blur copies the input's value into state. A blur
  // never triggers validation. The starting value is set on the DOM
  // property when the input mounts, never through `value` or
  // `defaultValue`: React mirrors those into the `value` attribute,
  // which would put a typed password into the page's markup.
  const latestValues = useRef(form.values);
  latestValues.current = form.values;
  const inputRefCallbacks = useRef<
    Record<string, (el: HTMLInputElement | HTMLSelectElement | null) => void>
  >({});
  const inputRef = (key: string) => {
    inputRefCallbacks.current[key] ??= (el) => {
      inputRefs.current[key] = el;
      const value = latestValues.current[key];
      if (el && value !== undefined) el.value = (value ?? '') as string;
    };
    return inputRefCallbacks.current[key];
  };
  const registerInput = (key: string) => ({
    name: key,
    ref: inputRef(key),
    onChange: (e: { target: { value: string } }) =>
      changeField(key, e.target.value),
    onBlur: (e: { target: { value: string } }) => {
      const value = e.target.value;
      setForm((prev) =>
        prev.values[key] === value
          ? prev
          : { ...prev, values: { ...prev.values, [key]: value } }
      );
    }
  });

  useEffect(() => {
    if (!streamPayer) return;
    // Match the legacy 0.7.x doneCreatedForm/doneStep4 payload shape
    // that custom render-prop integrators read from. Even when the
    // built-in form renders (renderPayerForm: true), customers wire
    // this callback for analytics, styling hooks, or to read the
    // schema. Sending only { streamPayer } would silently drop the
    // legacy contract.
    //
    // Fire for PAA carriers too: they don't have an `onboard_form`
    // (auth happens via redirect, not an inline form) but the SDK
    // still renders the PAA consent form below, and existing
    // integrations hooking doneCreatedForm for lifecycle tracking
    // should be notified for those carriers as well. formJsonSchema
    // is undefined in the PAA case.
    props.doneStep4?.({
      streamPayer,
      formJsonSchema: streamPayer.onboard_form,
      tenantTerms,
      streamTenant,
      toggleTermsOfUse: props.toggleTermsOfUse,
      returnToChoosePayer: returnToStep3 || (() => {}),
      validateCreds: props.validateCreds,
      email: props.email
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamPayer]);

  // PAA carriers authenticate via redirect and don't ship an
  // onboard_form (there's no inline credentials form to render). Don't
  // short-circuit them to the "carrier unavailable" alert; the
  // InteroperabilityPayerForm branch below handles them.
  // Reuse the same usePAA derivation as above: either the base flag,
  // its legacy alias, or the single-page variant counts as "PAA on".
  const wantsPAARedirect =
    !!streamPayer && !!usePAA && !!streamPayer.supports_interoperability_apis;
  if (!streamPayer || (!streamPayer.onboard_form && !wantsPAARedirect)) {
    return (
      <Card>
        <Alert variant="warning" title="Carrier unavailable">
          This account's carrier isn't available in this widget. Please contact
          your administrator.
        </Alert>
      </Card>
    );
  }

  const onSubmit = (values: FormValues) => {
    setSubmitting(true);
    setErrorMessage(null);
    const params = buildCredentialParams(
      values,
      streamPayer.id,
      props.userAddedUISchema
    );
    props.validateCreds({
      params,
      errorCallBack: ({ errorMessage }) => {
        setSubmitting(false);
        if (errorMessage) setErrorMessage(errorMessage);
      }
    });
  };

  // Check every field. On failure show all the errors and focus the
  // first invalid typed input; on success hand the checked values on.
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!formState) return;
    const result = validateCredentials(getValues(), formState.rules);
    setForm((prev) => ({ ...prev, errors: result.errors, submitted: true }));
    if (Object.keys(result.errors).length > 0) {
      const key = firstFocusableError(
        registered.current.keys(),
        result.errors,
        (k) => !!inputRefs.current[k]
      );
      if (key) inputRefs.current[key]?.focus();
      return;
    }
    onSubmit(result.values);
  };

  return (
    <Stack gap="md" id="easy-enroll-form-page">
      {(returnToStep3 || returnToStep2) && (
        <BackButton onClick={(returnToStep3 || returnToStep2) as () => void} />
      )}

      {errorMessage && (
        // Title omitted on purpose. The hardcoded "Couldn't connect"
        // string fit network failures but misled for account-conflict
        // errors (e.g. "this sign-in is already linked"); the backend's
        // message is descriptive enough on its own. If we add a title
        // later it should be derived from the error class on the wire,
        // not pinned in the SDK.
        <Alert variant="danger">{errorMessage}</Alert>
      )}

      {streamPolicyHolder?.login_correction_message && (
        <Alert variant="warning">
          {streamPolicyHolder.login_correction_message}
        </Alert>
      )}

      <Card>
        <Stack gap="lg">
          <PayerInfo
            payer={streamPayer}
            donePopUp={donePopUp}
            includePayerBlogs={includePayerBlogs}
          />

          {usePAA && streamPayer.supports_interoperability_apis ? (
            <InteroperabilityPayerForm
              streamPayer={streamPayer}
              streamTenant={streamTenant}
              tenantTerms={tenantTerms}
              email={props.email}
              enablePatientAccessAPISinglePage={usePAASingle}
              // The PAA form keeps its consent checkboxes in its own
              // state. It stays mounted under the Terms of Use dialog,
              // so its state survives the round trip and nothing is
              // handed to the SDK.
              handleTermsClick={() => props.toggleTermsOfUse()}
              validateCreds={props.validateCreds}
              handlePostError={({ errorMessage }) =>
                setErrorMessage(errorMessage)
              }
            />
          ) : (
            <form onSubmit={handleSubmit} id="easy-enroll-form">
              <Stack gap="md">
                {formState!.fields
                  .filter((f) => f.key !== 'showPassword')
                  .map((field) => {
                    if (field.type === 'password') {
                      return (
                        <PasswordInput
                          key={field.key}
                          label={field.title}
                          {...NO_SAVED_LOGIN}
                          {...registerInput(field.key)}
                          error={
                            errors[field.key]?.message as string | undefined
                          }
                        />
                      );
                    }
                    if (field.type === 'select' && field.options) {
                      const selectId = `tpa-select-${field.key}`;
                      const selectErrorId = `${selectId}-error`;
                      const selectError = errors[field.key]?.message as
                        | string
                        | undefined;
                      return (
                        <div key={field.key}>
                          <label
                            htmlFor={selectId}
                            className="tpa-block tpa-text-sm tpa-font-medium tpa-text-slate-700 tpa-mb-1.5"
                          >
                            {field.title}
                          </label>
                          <select
                            id={selectId}
                            {...registerInput(field.key)}
                            aria-invalid={selectError ? true : undefined}
                            aria-describedby={
                              selectError ? selectErrorId : undefined
                            }
                            className="tpa-w-full tpa-rounded-md tpa-border tpa-border-slate-300 tpa-px-3 tpa-py-2.5 focus:tpa-outline-none focus-visible:tpa-border-primary-500 focus-visible:tpa-ring-2 focus-visible:tpa-ring-primary-500"
                          >
                            <option value="">Select…</option>
                            {field.options.map((o) => (
                              <option key={o} value={o}>
                                {o}
                              </option>
                            ))}
                          </select>
                          {selectError && (
                            <p
                              id={selectErrorId}
                              className="tpa-mt-1.5 tpa-text-sm tpa-text-red-600"
                              role="alert"
                            >
                              {selectError}
                            </p>
                          )}
                        </div>
                      );
                    }
                    if (field.type === 'checkbox') {
                      return (
                        <Checkbox
                          key={field.key}
                          label={field.title}
                          checked={!!form.values[field.key]}
                          onChange={(e) =>
                            changeField(field.key, e.target.checked)
                          }
                          error={errors[field.key]?.message}
                        />
                      );
                    }
                    return (
                      <TextInput
                        key={field.key}
                        label={field.title}
                        type={field.type === 'date' ? 'date' : 'text'}
                        // Every text field, not only `username`: a
                        // password manager treats whichever text field
                        // precedes the password as the username, and
                        // some carriers name it differently.
                        {...(field.type === 'date' ? {} : NO_SAVED_LOGIN)}
                        {...registerInput(field.key)}
                        error={errors[field.key]?.message as string | undefined}
                      />
                    );
                  })}

                {/*
                  Keyboard-accessible Terms-of-Use trigger. The inline
                  link inside the checkbox label below is tabIndex={-1}
                  to keep the typed-field → checkbox → checkbox → submit
                  flow smooth, but keyboard-only users still need a way
                  to OPEN the terms before consenting. This dedicated
                  button sits between the credential fields and the
                  consent checkbox so it lands naturally in the tab
                  order, and serves the same `props.toggleTermsOfUse`.
                */}
                <button
                  type="button"
                  onClick={() => props.toggleTermsOfUse()}
                  className="tpa-self-start tpa-text-sm tpa-text-primary-600 tpa-underline focus-visible:tpa-outline-none focus-visible:tpa-ring-2 focus-visible:tpa-ring-primary-500 focus-visible:tpa-rounded"
                >
                  View Terms of Use
                </button>

                <Checkbox
                  checked={!!form.values.termsAndServices}
                  onChange={(e) =>
                    changeField('termsAndServices', e.target.checked)
                  }
                  error={errors.termsAndServices?.message}
                  // Plain text label, no nested interactive
                  // element. A `<button>` inside the `<label>`
                  // produced by Checkbox is invalid interactive-
                  // content nesting and causes inconsistent
                  // mouse / AT activation (clicking the button can
                  // also toggle the checkbox depending on the
                  // browser). The dedicated "View Terms of Use"
                  // button rendered above this checkbox is the
                  // keyboard / mouse / AT entry point for opening
                  // the modal.
                  label="I have read and agree to the Terms of Use."
                />

                <Checkbox
                  checked={!!form.values.tenantAcknowledgement}
                  onChange={(e) =>
                    changeField('tenantAcknowledgement', e.target.checked)
                  }
                  error={errors.tenantAcknowledgement?.message}
                  label={
                    <>
                      {streamTenant.terms_of_use &&
                      streamTenant.terms_of_use.length > 0
                        ? `I have read and agree to the Terms of Use for ${streamTenant.terms_of_use_message || streamTenant.name} and `
                        : ''}
                      I acknowledge that my claims will be automatically sent to{' '}
                      {streamTenant.terms_of_use_message || streamTenant.name}.
                    </>
                  }
                />

                {tenantTerms && (
                  <div className="tpa-text-xs tpa-text-slate-500 tpa-bg-slate-50 tpa-rounded-md tpa-p-3">
                    {tenantTerms}
                  </div>
                )}

                <Button
                  type="submit"
                  fullWidth
                  size="lg"
                  loading={submitting}
                  disabled={submitting}
                >
                  Validate credentials for {streamPayer.name}
                </Button>
                {streamPayer.redirect_vendor_name && (
                  <Text size="xs" color="muted" className="tpa-text-center">
                    Powered by {streamPayer.redirect_vendor_name}
                  </Text>
                )}
              </Stack>
            </form>
          )}
        </Stack>
      </Card>
    </Stack>
  );
};
