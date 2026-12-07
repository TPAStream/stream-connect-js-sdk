import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type CredentialsFormState,
  type CredentialsRules,
  TENANT_ACK_MESSAGE,
  TERMS_MESSAGE,
  applyFieldChange,
  buildCredentialParams,
  consentRules,
  credentialsFormKey,
  firstFocusableError,
  initialCredentialValues,
  propertyToRule,
  renderedFields,
  validateCredentials,
  withFieldDefaults,
  withTermsOverlay
} from './credentialsResolver.ts';

// Run with `npm run test:unit` (node --test). Node strips the types.

// A carrier form like the ones in production: required username and
// password, a required date of birth, a required plan select, and an
// optional member id.
const rules: CredentialsRules = {
  username: propertyToRule({ type: 'string' }, true),
  password: propertyToRule({ type: 'string', format: 'password' }, true),
  date_of_birth: propertyToRule({ type: 'string', format: 'date' }, true),
  plan: propertyToRule({ type: 'string', enum: ['PPO', 'HMO'] }, true),
  member_id: propertyToRule({ type: 'string' }, false),
  ...consentRules
};

const valid = {
  username: 'member',
  password: 'secret',
  date_of_birth: '1980-02-03',
  plan: 'PPO',
  member_id: '',
  termsAndServices: true,
  tenantAcknowledgement: true
};

const errorsFor = (values: Record<string, unknown>) =>
  validateCredentials(values, rules).errors;

test('all valid returns the values and no errors', () => {
  const result = validateCredentials(valid, rules);
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.values, valid);
});

test('a required field left empty says Required', () => {
  const errors = errorsFor({ ...valid, username: '' });
  assert.deepEqual(Object.keys(errors), ['username']);
  assert.equal(errors.username?.message, 'Required');
});

test('a required field that is missing says Required', () => {
  const { username: _, ...rest } = valid;
  assert.equal(errorsFor(rest).username?.message, 'Required');
});

test('a required field that is filled passes', () => {
  assert.equal(errorsFor({ ...valid, username: 'x' }).username, undefined);
});

test('an optional field may be empty, missing or filled', () => {
  assert.equal(errorsFor({ ...valid, member_id: '' }).member_id, undefined);
  assert.equal(errorsFor({ ...valid, member_id: 'A1' }).member_id, undefined);
  const { member_id: _, ...rest } = valid;
  const result = validateCredentials(rest, rules);
  assert.deepEqual(result.errors, {});
  assert.equal('member_id' in result.values, false);
});

test('a required date field must be filled', () => {
  assert.equal(
    errorsFor({ ...valid, date_of_birth: '' }).date_of_birth?.message,
    'Required'
  );
  assert.equal(errorsFor(valid).date_of_birth, undefined);
});

test('a required select must have an option chosen', () => {
  // The placeholder option "Select…" has the value "".
  assert.equal(errorsFor({ ...valid, plan: '' }).plan?.message, 'Required');
  assert.equal(errorsFor({ ...valid, plan: 'HMO' }).plan, undefined);
});

test('the terms checkbox unchecked gives its own message', () => {
  const errors = errorsFor({ ...valid, termsAndServices: false });
  assert.deepEqual(Object.keys(errors), ['termsAndServices']);
  assert.equal(errors.termsAndServices?.message, TERMS_MESSAGE);
  assert.equal(
    TERMS_MESSAGE,
    'You must agree to the terms and services.',
    'visible text unchanged from 0.8.5'
  );
});

test('the tenant checkbox unchecked gives its own message', () => {
  const errors = errorsFor({ ...valid, tenantAcknowledgement: false });
  assert.deepEqual(Object.keys(errors), ['tenantAcknowledgement']);
  assert.equal(errors.tenantAcknowledgement?.message, TENANT_ACK_MESSAGE);
  assert.equal(
    TENANT_ACK_MESSAGE,
    'You must acknowledge that claims will be sent to the tenant.'
  );
});

test('a failing form reports every failing field at once', () => {
  const errors = errorsFor({
    ...valid,
    password: '',
    termsAndServices: false,
    tenantAcknowledgement: false
  });
  assert.deepEqual(Object.keys(errors).sort(), [
    'password',
    'tenantAcknowledgement',
    'termsAndServices'
  ]);
});

test('keys the rules do not name are dropped, as zod did', () => {
  const result = validateCredentials({ ...valid, extra: 'x' }, rules);
  assert.equal('extra' in result.values, false);
});

test('boolean fields: optional may be missing, required must be set', () => {
  const r: CredentialsRules = {
    opt: propertyToRule({ type: 'boolean' }, false),
    req: propertyToRule({ type: 'boolean' }, true)
  };
  assert.deepEqual(validateCredentials({ req: false }, r).errors, {});
  assert.equal(validateCredentials({}, r).errors.req?.message, 'Required');
  assert.equal(
    validateCredentials({ req: 'yes' }, r).errors.req?.message,
    'Expected boolean, received string'
  );
});

test('numeric fields: blank required fails, blank optional is omitted', () => {
  const r: CredentialsRules = {
    req: propertyToRule({ type: 'integer' }, true),
    opt: propertyToRule({ type: 'number' }, false)
  };
  assert.equal(
    validateCredentials({ req: '', opt: '' }, r).errors.req?.message,
    'Required'
  );
  assert.equal(
    validateCredentials({ req: 'abc', opt: '' }, r).errors.req?.message,
    'Expected number, received nan'
  );
  const ok = validateCredentials({ req: '42', opt: '  ' }, r);
  assert.deepEqual(ok.errors, {});
  assert.deepEqual(ok.values, { req: 42, opt: undefined });
});

// Form state: what the react-hook-form setup did before it was removed.

test('starting values: the known username and two clear consent boxes', () => {
  assert.deepEqual(initialCredentialValues('suggested'), {
    username: 'suggested',
    termsAndServices: false,
    tenantAcknowledgement: false
  });
  assert.deepEqual(initialCredentialValues(''), {
    username: '',
    termsAndServices: false,
    tenantAcknowledgement: false
  });
});

// The Terms of Use round trip. Up to 0.8.8 "View Terms of Use" copied
// the form's values, password included, into the SDK's state, and the
// next form mounted started from that copy, even another carrier's.
// The SDK now keeps no copy: the form stays mounted (same key) under
// the dialog, and another carrier gets a new key, so a fresh form.

// A plain username and password carrier.
const carrierFields = [
  { key: 'username', type: 'text' },
  { key: 'password', type: 'password' }
];
const carrierRules = (fields: typeof carrierFields): CredentialsRules => ({
  ...Object.fromEntries(
    fields.map((f) => [
      f.key,
      propertyToRule(
        { type: 'string', format: f.type === 'password' ? 'password' : '' },
        true
      )
    ])
  ),
  ...consentRules
});

// The parts of the SDK's state these tests look at.
interface SdkStateSlice {
  termsOfUse: boolean;
  step: number;
  streamPayer: { id: number } | null;
  policyHolderId: number | null;
}

const typeCredentials = (payerId: number) => {
  const rules = carrierRules(carrierFields);
  let form: CredentialsFormState = {
    values: withFieldDefaults(
      initialCredentialValues(''),
      renderedFields(carrierFields)
    ),
    errors: {},
    submitted: false
  };
  form = applyFieldChange(form, 'username', `member-${payerId}`, rules);
  form = applyFieldChange(form, 'password', `secret-${payerId}`, rules);
  form = applyFieldChange(form, 'termsAndServices', true, rules);
  return form;
};

test('terms round trip on one carrier keeps the same form and its values', () => {
  const sdk: SdkStateSlice = {
    termsOfUse: false,
    step: 4,
    streamPayer: { id: 7 },
    policyHolderId: null
  };
  const keyBefore = credentialsFormKey(7, sdk.policyHolderId);
  const typed = typeCredentials(7);

  const opened = withTermsOverlay(sdk, true);
  assert.equal(opened.termsOfUse, true);
  const closed = withTermsOverlay(opened, 'toggle');
  assert.equal(closed.termsOfUse, false);

  // Only termsOfUse changed: the form's key is the same, so React keeps
  // the mounted form, and with it the values typed before the dialog.
  assert.deepEqual(closed, sdk);
  assert.equal(credentialsFormKey(7, closed.policyHolderId), keyBefore);
  assert.equal(typed.values.username, 'member-7');
  assert.equal(typed.values.password, 'secret-7');
  assert.equal(typed.values.termsAndServices, true);
});

test('another carrier after viewing terms starts with an empty form', () => {
  const sdk: SdkStateSlice = {
    termsOfUse: false,
    step: 4,
    streamPayer: { id: 7 },
    policyHolderId: null
  };
  typeCredentials(7);
  const afterTerms = withTermsOverlay(withTermsOverlay(sdk, true), false);
  // Back to the picker, then another carrier.
  const picked: SdkStateSlice = {
    ...afterTerms,
    step: 4,
    streamPayer: { id: 9 }
  };

  assert.notEqual(
    credentialsFormKey(9, picked.policyHolderId),
    credentialsFormKey(7, sdk.policyHolderId)
  );
  // A new key mounts a new form, which starts from these values only.
  const fresh = withFieldDefaults(
    initialCredentialValues(''),
    renderedFields(carrierFields)
  );
  assert.deepEqual(fresh, {
    username: '',
    password: '',
    termsAndServices: false,
    tenantAcknowledgement: false
  });
  // The same carrier for another policy holder is a new form too.
  assert.notEqual(credentialsFormKey(7, 1), credentialsFormKey(7, null));
  assert.notEqual(credentialsFormKey(7, 1), credentialsFormKey(7, 2));
});

test('nothing typed is stored in the SDK state, before or after submit', () => {
  const sdk: SdkStateSlice & Record<string, unknown> = {
    termsOfUse: false,
    step: 4,
    streamPayer: { id: 7 },
    policyHolderId: null
  };
  const typed = typeCredentials(7);
  // The terms dialog, opened and closed twice, as the member might.
  let state = sdk;
  for (const open of [true, false, 'toggle', 'toggle'] as const) {
    state = withTermsOverlay(state, open);
  }
  // The submit hands the params to validateCreds and nowhere else.
  const params = buildCredentialParams(
    validateCredentials(
      { ...typed.values, tenantAcknowledgement: true },
      carrierRules(carrierFields)
    ).values,
    7
  );
  assert.equal(params.password, 'secret-7');
  // A successful submit returns to the picker (SDK.tsx validateCreds).
  const afterSubmit = {
    ...state,
    termsOfUse: false,
    policyHolderId: null,
    streamPayer: null,
    step: 3
  };

  for (const s of [state, afterSubmit]) {
    const stored = JSON.stringify(s);
    assert.ok(!stored.includes('secret-7'), 'password stored in SDK state');
    assert.ok(!stored.includes('member-7'), 'username stored in SDK state');
    assert.ok(!('formData' in s), 'the SDK state has a formData copy');
  }
});

test('rendered fields: screen order, no showPassword, consent last', () => {
  assert.deepEqual(
    renderedFields([
      { key: 'username', type: 'text' },
      { key: 'showPassword', type: 'checkbox' },
      { key: 'password', type: 'password' },
      { key: 'plan', type: 'select' },
      { key: 'date_of_birth', type: 'date' },
      { key: 'is_primary', type: 'checkbox' }
    ]),
    [
      ['username', 'input'],
      ['password', 'input'],
      ['plan', 'input'],
      ['date_of_birth', 'input'],
      ['is_primary', 'checkbox'],
      ['termsAndServices', 'checkbox'],
      ['tenantAcknowledgement', 'checkbox']
    ]
  );
});

test('a rendered input with no value holds "", a checkbox undefined', () => {
  const start = { username: 'u', termsAndServices: false, kept: null };
  const filled = withFieldDefaults(start, [
    ['username', 'input'],
    ['password', 'input'],
    ['kept', 'input'],
    ['is_primary', 'checkbox'],
    ['termsAndServices', 'checkbox']
  ]);
  assert.deepEqual(filled, {
    username: 'u',
    termsAndServices: false,
    kept: null,
    password: '',
    is_primary: undefined
  });
  assert.equal('is_primary' in filled, true);
  assert.deepEqual(start, {
    username: 'u',
    termsAndServices: false,
    kept: null
  });
  assert.equal(withFieldDefaults(filled, [['password', 'input']]), filled);
});

const fresh = (values: Record<string, unknown> = valid) => ({
  values,
  errors: {},
  submitted: false
});

test('before the first submit, a change is stored but not checked', () => {
  const next = applyFieldChange(fresh(), 'username', '', rules);
  assert.equal(next.values.username, '');
  assert.deepEqual(next.errors, {});
});

test('after a submit, a change rechecks only the changed field', () => {
  const submitted = {
    values: { ...valid, username: '', password: '' },
    errors: {
      username: { type: 'too_small', message: 'Required' },
      password: { type: 'too_small', message: 'Required' }
    },
    submitted: true
  };
  // Filling one field clears its error and leaves the other.
  const a = applyFieldChange(submitted, 'username', 'member', rules);
  assert.deepEqual(Object.keys(a.errors), ['password']);
  // Emptying a valid field shows its error at once.
  const b = applyFieldChange(a, 'date_of_birth', '', rules);
  assert.equal(b.errors.date_of_birth?.message, 'Required');
  // Unticking a consent box shows its message; ticking clears it.
  const c = applyFieldChange(b, 'termsAndServices', false, rules);
  assert.equal(c.errors.termsAndServices?.message, TERMS_MESSAGE);
  const d = applyFieldChange(c, 'termsAndServices', true, rules);
  assert.equal(d.errors.termsAndServices, undefined);
  assert.equal(d.submitted, true);
});

test('focus goes to the first erroring field that can take focus', () => {
  const errors = {
    termsAndServices: { type: 'invalid_literal', message: TERMS_MESSAGE },
    password: { type: 'too_small', message: 'Required' },
    plan: { type: 'too_small', message: 'Required' }
  };
  const order = ['username', 'password', 'plan', 'termsAndServices'];
  const inputs = new Set(['username', 'password', 'plan']);
  assert.equal(
    firstFocusableError(order, errors, (k) => inputs.has(k)),
    'password'
  );
  // Only checkbox errors: nothing is focused.
  assert.equal(
    firstFocusableError(
      order,
      { termsAndServices: errors.termsAndServices },
      (k) => inputs.has(k)
    ),
    undefined
  );
});

test('the submitted params keep their shape and precedence', () => {
  const params = buildCredentialParams(
    { ...valid, payer_id: 'from-schema', accept: 'from-schema' },
    17,
    { customer_field: 'x', username: 'from-customer', payer_id: 'nope' }
  );
  assert.deepEqual(params, {
    customer_field: 'x',
    username: 'member',
    payer_id: 17,
    password: 'secret',
    date_of_birth: '1980-02-03',
    plan: 'PPO',
    member_id: '',
    termsAndServices: true,
    tenantAcknowledgement: true,
    accept: true,
    tenants_accept: [true]
  });
  assert.deepEqual(Object.keys(params), [
    'customer_field',
    'username',
    'payer_id',
    'password',
    'date_of_birth',
    'plan',
    'member_id',
    'termsAndServices',
    'tenantAcknowledgement',
    'accept',
    'tenants_accept'
  ]);
  // A carrier with no username or password field still pins both keys.
  const noLogin = buildCredentialParams({ member_id: 'A1' }, 3);
  assert.deepEqual(Object.keys(noLogin), [
    'member_id',
    'username',
    'password',
    'payer_id',
    'accept',
    'tenants_accept'
  ]);
  assert.equal(noLogin.username, undefined);
});
