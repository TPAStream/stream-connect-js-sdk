import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enrollmentParams } from './enrollmentParams.ts';

// Run with `npm run test:unit` (node --test). Node strips the types.

const user = {
  email: 'member@example.com',
  policy_holders: [{ id: 1, username: 'jdoe', login_problem: 'Bad password' }]
};

test('sends the member email and the employer, not the user object', () => {
  const body = enrollmentParams({ username: 'jdoe', payer_id: 7 }, user, 42);
  assert.deepEqual(body, {
    username: 'jdoe',
    payer_id: 7,
    user_email: 'member@example.com',
    employer_id: 42
  });
  assert.equal('user' in body, false);
});

test('the widget values win over form values with the same name', () => {
  const body = enrollmentParams(
    { user_email: 'typed@example.com', employer_id: 1 },
    user,
    42
  );
  assert.equal(body.user_email, 'member@example.com');
  assert.equal(body.employer_id, 42);
});
