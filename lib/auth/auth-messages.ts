// What to tell the user when Supabase Auth refuses a sign-in, sign-up or password request.
// Messages never say whether an email address has an account.

export interface AuthErrorLike {
  code?: string;
  status?: number;
  message?: string;
}

export const EMAIL_NOT_CONFIRMED = 'email_not_confirmed';

const BY_CODE: Record<string, string> = {
  invalid_credentials: 'Incorrect email or password.',
  [EMAIL_NOT_CONFIRMED]: 'Confirm your email address first. Check your inbox for the link.',
  weak_password: 'That password is too weak. Choose a longer or less common one.',
  same_password: 'Choose a password you have not used on this account.',
  signup_disabled: 'New accounts are not open right now.',
  email_provider_disabled: 'Email sign-in is not enabled.',
  email_address_invalid: 'That email address does not look valid.',
  validation_failed: 'Check the email address and password and try again.',
  over_email_send_rate_limit: 'Too many emails requested. Wait a few minutes and try again.',
  over_request_rate_limit: 'Too many attempts. Wait a minute and try again.',
  session_not_found: 'This link has expired. Request a new one.',
  otp_expired: 'This link has expired. Request a new one.',
};

export function authErrorMessage(error: AuthErrorLike): string {
  if (error.code && BY_CODE[error.code]) return BY_CODE[error.code];
  if (error.status === 429) return BY_CODE.over_request_rate_limit;
  // Older servers send no code for a wrong password.
  if (error.message === 'Invalid login credentials') return BY_CODE.invalid_credentials;
  return 'Something went wrong. Try again.';
}

/** Notices the login page shows for `?notice=`, set by the callback route and the email-link pages. */
export const LOGIN_NOTICES: Record<string, { tone: 'error' | 'info'; text: string }> = {
  shared: {
    tone: 'info',
    text: 'Someone shared an EEG session with you. Use the email address the invitation was sent to and you will find it under "Shared with me".',
  },
  'link-failed': {
    tone: 'error',
    text: 'That link did not sign you in. Links work once and expire. If you were confirming your email, sign in below; otherwise request a new link.',
  },
};
