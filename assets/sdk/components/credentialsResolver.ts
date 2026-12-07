/**
 * Validation for the carrier credential form (EnterCredentials).
 *
 * Until 0.8.6 this form was validated by a zod schema built at render
 * time from the carrier's `onboard_form.schema`. zod was the SDK's only
 * runtime dependency with an open advisory, and the form needs four
 * rules, so this module replaces it. It keeps zod 3's behaviour for
 * every rule the form used, including the visible error messages and
 * the stripping of keys the schema does not name.
 */

export type FieldRule =
  /** Text, password, date and select fields. */
  | { kind: 'string'; required: boolean }
  | { kind: 'boolean'; required: boolean }
  /** `type: integer | number` properties; the input value is a string. */
  | { kind: 'number'; required: boolean }
  /** A checkbox that must be ticked, with its own error message. */
  | { kind: 'mustBeTrue'; message: string };

export type CredentialsRules = Record<string, FieldRule>;

export type FormValues = Record<string, unknown>;

export interface FieldError {
  type: string;
  message: string;
}

export const TERMS_MESSAGE = 'You must agree to the terms and services.';
export const TENANT_ACK_MESSAGE =
  'You must acknowledge that claims will be sent to the tenant.';

/** The two consent checkboxes every carrier form carries. */
export const consentRules: CredentialsRules = {
  termsAndServices: { kind: 'mustBeTrue', message: TERMS_MESSAGE },
  tenantAcknowledgement: { kind: 'mustBeTrue', message: TENANT_ACK_MESSAGE }
};

/**
 * Translate one JSON Schema property into a rule. The carrier
 * onboard_form schemas in production are uniformly simple: string
 * fields with an optional enum or format. An enum is always a string
 * (a select). Anything else that is not boolean or numeric is treated
 * as a string, as before.
 */
export const propertyToRule = (
  // biome-ignore lint/suspicious/noExplicitAny: schema shape is dynamic
  property: any,
  required: boolean
): FieldRule => {
  if (property?.enum && Array.isArray(property.enum)) {
    return { kind: 'string', required };
  }
  switch (property?.type) {
    case 'boolean':
      return { kind: 'boolean', required };
    case 'integer':
    case 'number':
      return { kind: 'number', required };
    default:
      return { kind: 'string', required };
  }
};

/** zod 3's name for the type of a value, used in "Expected X, received Y". */
const typeName = (v: unknown): string => {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isNaN(v) ? 'nan' : 'number';
  if (v instanceof Date) return 'date';
  if (v instanceof Map) return 'map';
  if (v instanceof Set) return 'set';
  if (v instanceof Promise) return 'promise';
  return typeof v;
};

/** zod 3 says "Required" when the value is missing altogether. */
const invalidType = (expected: string, v: unknown): FieldError => ({
  type: 'invalid_type',
  message:
    v === undefined
      ? 'Required'
      : `Expected ${expected}, received ${typeName(v)}`
});

const REQUIRED: FieldError = { type: 'too_small', message: 'Required' };

type Outcome = { ok: true; value: unknown } | { ok: false; error: FieldError };

const toNumber = (v: unknown): Outcome => {
  const n = Number(v);
  return Number.isNaN(n)
    ? { ok: false, error: invalidType('number', n) }
    : { ok: true, value: n };
};

const checkField = (rule: FieldRule, v: unknown): Outcome => {
  switch (rule.kind) {
    case 'mustBeTrue':
      return v === true
        ? { ok: true, value: true }
        : {
            ok: false,
            error: { type: 'invalid_literal', message: rule.message }
          };
    case 'boolean':
      if (v === undefined && !rule.required) return { ok: true, value: v };
      return typeof v === 'boolean'
        ? { ok: true, value: v }
        : { ok: false, error: invalidType('boolean', v) };
    case 'string':
      if (v === undefined && !rule.required) return { ok: true, value: v };
      if (typeof v !== 'string') {
        return { ok: false, error: invalidType('string', v) };
      }
      if (rule.required && v.length < 1) return { ok: false, error: REQUIRED };
      return { ok: true, value: v };
    case 'number':
      if (rule.required) {
        // The raw input must be a non-empty string before it is turned
        // into a number, so a blank field fails instead of becoming 0.
        if (typeof v !== 'string') {
          return { ok: false, error: invalidType('string', v) };
        }
        if (v.length < 1) return { ok: false, error: REQUIRED };
        return toNumber(v);
      }
      // Optional: a blank input means "not provided", not 0.
      if (v === undefined || (typeof v === 'string' && v.trim() === '')) {
        return { ok: true, value: undefined };
      }
      return toNumber(v);
  }
};

/**
 * Check `values` against `rules`. On success `values` holds only the
 * keys the rules name (numbers converted); on failure it is empty and
 * `errors` holds one error per failing field.
 */
export const validateCredentials = (
  values: FormValues,
  rules: CredentialsRules
): { values: FormValues; errors: Record<string, FieldError> } => {
  const out: FormValues = {};
  const errors: Record<string, FieldError> = {};
  for (const [key, rule] of Object.entries(rules)) {
    const result = checkField(rule, values[key]);
    if (!result.ok) {
      errors[key] = result.error;
    } else if (result.value !== undefined || key in values) {
      out[key] = result.value;
    }
  }
  if (Object.keys(errors).length > 0) return { values: {}, errors };
  return { values: out, errors };
};

/*
 * Form state for EnterCredentials. Through 0.8.8 the form ran on
 * react-hook-form (mode `onSubmit`, reValidateMode `onChange`), which
 * was removed to bundle fewer third-party libraries. The helpers below
 * keep its behaviour: nothing is checked until the first
 * submit; a submit checks every field; after that, each change rechecks
 * only the field that changed.
 */

/** A typed input (text, password, date, select) or a checkbox. */
export type FieldKind = 'input' | 'checkbox';

export type FieldErrors = Record<string, FieldError>;

export interface CredentialsFormState {
  values: FormValues;
  errors: FieldErrors;
  /** True after the first submit, valid or not. */
  submitted: boolean;
}

/**
 * The values the form starts with: the username the server already
 * holds for this policy holder (or ""), and both consent boxes clear.
 *
 * Nothing typed earlier is restored. Up to 0.8.8 the "View Terms of
 * Use" button copied every value, the password included, into the SDK
 * component's state, and the next form to mount started from that
 * copy, even the form for a different carrier. The copy was never
 * needed: the Terms of Use dialog opens on top of the form, so the
 * form stays mounted and keeps what was typed in its own state.
 */
export const initialCredentialValues = (
  suggestedUsername: string
): FormValues => ({
  username: suggestedUsername,
  termsAndServices: false,
  tenantAcknowledgement: false
});

/**
 * The React key for one credentials form. The form keeps what the
 * member typed only while this key stays the same: the Terms of Use
 * dialog opening and closing leaves it alone, and a different carrier
 * or policy holder gets a new key, so a fresh, empty form.
 */
export const credentialsFormKey = (
  payerId: number | string,
  policyHolderId: number | null | undefined
): string => `${payerId}:${policyHolderId ?? 'new'}`;

/**
 * The SDK state change when the Terms of Use dialog opens (`true`),
 * closes (`false`) or flips (`'toggle'`). Only `termsOfUse` changes.
 * Form values handed to `toggleTermsOfUse` (the built-in form did this
 * up to 0.8.8, and headless integrations may still do it) are not
 * stored anywhere.
 */
export const withTermsOverlay = <S extends { termsOfUse: boolean }>(
  prev: S,
  open: boolean | 'toggle'
): S => ({
  ...prev,
  termsOfUse: open === 'toggle' ? !prev.termsOfUse : open
});

/**
 * The fields the form puts on screen, in screen order, with the two
 * consent checkboxes last. `showPassword` is never rendered.
 */
export const renderedFields = (
  fields: Array<{ key: string; type: string }>
): Array<[string, FieldKind]> => [
  ...fields
    .filter((f) => f.key !== 'showPassword')
    .map((f): [string, FieldKind] => [
      f.key,
      f.type === 'checkbox' ? 'checkbox' : 'input'
    ]),
  ['termsAndServices', 'checkbox'],
  ['tenantAcknowledgement', 'checkbox']
];

/**
 * Give each rendered field a value, as react-hook-form did when the
 * field mounted: a typed input with no value holds its empty value "",
 * and a checkbox with no value is present as `undefined`. Returns
 * `values` itself when nothing is missing.
 */
export const withFieldDefaults = (
  values: FormValues,
  fields: Iterable<[string, FieldKind]>
): FormValues => {
  let out = values;
  for (const [key, kind] of fields) {
    const missing =
      kind === 'input' ? values[key] === undefined : !(key in values);
    if (!missing) continue;
    if (out === values) out = { ...values };
    out[key] = kind === 'input' ? '' : undefined;
  }
  return out;
};

/** Store a changed value; after the first submit, recheck that field only. */
export const applyFieldChange = (
  state: CredentialsFormState,
  key: string,
  value: unknown,
  rules: CredentialsRules
): CredentialsFormState => {
  const values = { ...state.values, [key]: value };
  if (!state.submitted) return { ...state, values };
  const error = validateCredentials(values, rules).errors[key];
  let errors = state.errors;
  if (error) {
    errors = { ...errors, [key]: error };
  } else if (key in errors) {
    const { [key]: _removed, ...rest } = errors;
    errors = rest;
  }
  return { ...state, values, errors };
};

/**
 * The field to focus after a failed submit: the first, in screen order,
 * that has an error and can take focus (checkboxes never did).
 */
export const firstFocusableError = (
  keys: Iterable<string>,
  errors: FieldErrors,
  canFocus: (key: string) => boolean
): string | undefined => {
  for (const key of keys) {
    if (errors[key] && canFocus(key)) return key;
  }
  return undefined;
};

/** The `params` handed to `validateCreds` for a valid submit. */
export const buildCredentialParams = (
  values: FormValues,
  payerId: unknown,
  userAddedUISchema?: Record<string, unknown>
): Record<string, unknown> => ({
  // Customer-supplied extras land first; carrier form values land
  // next; canonical SDK-controlled fields are spread LAST so they
  // can't be overwritten by either source. A carrier schema with a
  // `payer_id` / `accept` / `tenants_accept` field would otherwise
  // clobber the SDK's value via the trailing `...values`.
  ...(userAddedUISchema || {}),
  ...values,
  username: values.username,
  password: values.password,
  // NOTE: do not re-pin `date_of_birth` here. Carrier form values are
  // keyed by their JSON-schema property name (`date_of_birth`), so
  // `...values` already carries it. A trailing
  // `date_of_birth: values.dateOfBirth || null` used to sit here —
  // camelCase, which no carrier schema ever emits — so it resolved to
  // `null` and clobbered whatever the member typed. Harmless in 0.7.x
  // (which spread `...formData` LAST so the real value won), it became
  // data-destroying when 0.8.0 inverted the spread order, 422ing every
  // new Medical Mutual / SimplePay Health enrollment.
  payer_id: payerId,
  accept: values.termsAndServices,
  tenants_accept: [values.tenantAcknowledgement]
});
