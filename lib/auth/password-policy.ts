// Password rules for email sign-up and password reset, checked in the browser before the request
// is sent. Supabase enforces its own minimum on the server; keep that setting at or above this one.
export const MIN_PASSWORD_LENGTH = 8;
// bcrypt, which Supabase uses, ignores everything past 72 bytes.
export const MAX_PASSWORD_BYTES = 72;

/** Returns what is wrong with a new password, or null when it is acceptable. */
export function passwordProblem(password: string, confirmation?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return `Use at most ${MAX_PASSWORD_BYTES} characters.`;
  }
  if (password.trim().length === 0) {
    return 'A password cannot be only spaces.';
  }
  if (confirmation !== undefined && confirmation !== password) {
    return 'The two passwords do not match.';
  }
  return null;
}
