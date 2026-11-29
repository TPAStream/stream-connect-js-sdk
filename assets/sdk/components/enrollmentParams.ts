// The body of a credential submit. The server identifies the member by
// `user_email`, so the widget sends the address, not the whole user object
// with every policy holder.
export const enrollmentParams = (
  params: Record<string, unknown>,
  user: { email: string },
  employerId: number
): Record<string, unknown> => ({
  ...params,
  user_email: user.email,
  employer_id: employerId
});
