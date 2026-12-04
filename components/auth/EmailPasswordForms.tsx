'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase-client';
import { DEFAULT_REDIRECT, safeRedirect } from '@/lib/safe-redirect';
import { MIN_PASSWORD_LENGTH, passwordProblem } from '@/lib/auth/password-policy';
import { authErrorMessage, EMAIL_NOT_CONFIRMED, LOGIN_NOTICES } from '@/lib/auth/auth-messages';
import { confirmUrl, type EmailLinkType } from '@/lib/auth/email-links';
import { Field, Message, PRIMARY_BUTTON, TEXT_LINK } from './fields';

const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters.`;

/** Carries the post-login return path from one auth page to the next. */
function useReturnPath() {
  const redirectTo = safeRedirect(useSearchParams().get('redirect'));
  const query = redirectTo === DEFAULT_REDIRECT ? '' : `?redirect=${encodeURIComponent(redirectTo)}`;
  return { redirectTo, query };
}

/** Where the emailed link opens: the confirm page on the site the request came from. */
function emailLinkTarget() {
  return confirmUrl(window.location.origin);
}

export function SignInForm() {
  const router = useRouter();
  const { redirectTo, query } = useReturnPath();
  const notice = LOGIN_NOTICES[useSearchParams().get('notice') ?? ''];
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);

  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    setUnconfirmed(false);
    try {
      const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setError(authErrorMessage(error));
        setUnconfirmed(error.code === EMAIL_NOT_CONFIRMED);
        return;
      }
      router.push(redirectTo);
      router.refresh();
    } catch (err) {
      console.error(err);
      setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const resendConfirmation = async () => {
    setBusy(true);
    try {
      const { error } = await createClient().auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: emailLinkTarget() },
      });
      if (error) {
        setError(authErrorMessage(error));
      } else {
        setError(null);
        setUnconfirmed(false);
        setInfo('Confirmation email sent. Check your inbox.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={signIn} className="space-y-4">
      {notice && !error && !info && <Message tone={notice.tone}>{notice.text}</Message>}
      {info && <Message tone="info">{info}</Message>}
      {error && (
        <Message tone="error">
          {error}
          {unconfirmed && (
            <button type="button" onClick={resendConfirmation} disabled={busy} className="ml-2 underline font-medium">
              Resend the email
            </button>
          )}
        </Message>
      )}

      <Field
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        id="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      <div className="text-right text-sm">
        <Link href={`/forgot-password${query}`} className={TEXT_LINK}>
          Forgot password?
        </Link>
      </div>

      <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
        {busy ? 'Signing in...' : 'Sign in'}
      </button>

      <p className="text-center text-sm text-gray-700">
        New to Squiggly?{' '}
        <Link href={`/signup${query}`} className={TEXT_LINK}>
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm() {
  const router = useRouter();
  const { redirectTo, query } = useReturnPath();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const signUp = async (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, confirmation);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const address = email.trim();
      const { data, error } = await createClient().auth.signUp({
        email: address,
        password,
        options: { emailRedirectTo: emailLinkTarget() },
      });
      if (error) {
        setError(authErrorMessage(error));
        return;
      }
      if (data.session) {
        // The project does not require email confirmation: the account is usable at once.
        router.push(redirectTo);
        router.refresh();
        return;
      }
      // Same screen whether the address is new or already registered.
      setSentTo(address);
    } catch (err) {
      console.error(err);
      setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <div className="space-y-4">
        <Message tone="info">
          Check <strong>{sentTo}</strong> for a link to confirm your address. If you already have an
          account with this address, sign in or reset your password instead.
        </Message>
        <p className="text-center text-sm">
          <Link href={`/login${query}`} className={TEXT_LINK}>
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={signUp} className="space-y-4">
      {error && <Message tone="error">{error}</Message>}

      <Field
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        id="new-password"
        label="Password"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        hint={PASSWORD_HINT}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Field
        id="confirm-password"
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        value={confirmation}
        onChange={(e) => setConfirmation(e.target.value)}
      />

      <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
        {busy ? 'Creating account...' : 'Create account'}
      </button>

      <p className="text-center text-sm text-gray-700">
        Already have an account?{' '}
        <Link href={`/login${query}`} className={TEXT_LINK}>
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const { query } = useReturnPath();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const address = email.trim();
      const { error } = await createClient().auth.resetPasswordForEmail(address, {
        redirectTo: emailLinkTarget(),
      });
      if (error) {
        setError(authErrorMessage(error));
        return;
      }
      setSentTo(address);
    } catch (err) {
      console.error(err);
      setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={sendLink} className="space-y-4">
      {error && <Message tone="error">{error}</Message>}
      {sentTo ? (
        <Message tone="info">
          If <strong>{sentTo}</strong> has an account, a link to set a new password is on its way.
          The link works once and expires after a short time.
        </Message>
      ) : (
        <>
          <Field
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
            {busy ? 'Sending...' : 'Email me a reset link'}
          </button>
        </>
      )}

      <p className="text-center text-sm">
        <Link href={`/login${query}`} className={TEXT_LINK}>
          Back to sign in
        </Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  // undefined while checking, null when not signed in, otherwise the account's email address.
  const [account, setAccount] = useState<string | null | undefined>(undefined);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The emailed link signs the user in on the confirm page before sending them here.
  useEffect(() => {
    let cancelled = false;
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!cancelled) setAccount(data.user ? (data.user.email ?? '') : null);
      })
      .catch(() => {
        if (!cancelled) setAccount(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, confirmation);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setError(authErrorMessage(error));
        return;
      }
      // End the session the link opened, so the new password is what signs the user in.
      await supabase.auth.signOut({ scope: 'local' });
      router.push('/login?notice=password-updated');
      router.refresh();
    } catch (err) {
      console.error(err);
      setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (account === undefined) {
    return <p className="text-center text-sm text-gray-500">Checking your link...</p>;
  }

  if (account === null) {
    return (
      <div className="space-y-4">
        <Message tone="error">This reset link has expired or was already used.</Message>
        <p className="text-center text-sm">
          <Link href="/forgot-password" className={TEXT_LINK}>
            Request a new link
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <p className="text-sm text-gray-700">
        Setting a new password for <strong className="break-all">{account}</strong>. If this is not
        your account, close this page.
      </p>
      {error && <Message tone="error">{error}</Message>}
      <Field
        id="new-password"
        label="New password"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        hint={PASSWORD_HINT}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Field
        id="confirm-password"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        value={confirmation}
        onChange={(e) => setConfirmation(e.target.value)}
      />
      <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
        {busy ? 'Saving...' : 'Set new password'}
      </button>
    </form>
  );
}

/**
 * The page an emailed link opens. Nothing is redeemed until the button is pressed, in this
 * browser, by the person looking at it.
 */
export function ConfirmEmailLink({ tokenHash, type }: { tokenHash: string | null; type: EmailLinkType | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(!tokenHash || !type);

  const redeem = async () => {
    if (!tokenHash || !type) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (error) {
        setFailed(true);
        return;
      }
      if (type === 'recovery') {
        router.replace('/reset-password');
      } else {
        // Confirming an address proves who owns it, not who is at this browser: sign in to go on.
        await supabase.auth.signOut({ scope: 'local' });
        router.replace('/login?notice=confirmed');
      }
      router.refresh();
    } catch (err) {
      console.error(err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (failed) {
    return (
      <div className="space-y-4">
        <Message tone="error">This link has expired or was already used.</Message>
        <p className="text-center text-sm text-gray-700">
          <Link href="/forgot-password" className={TEXT_LINK}>
            Request a password reset
          </Link>{' '}
          or{' '}
          <Link href="/login" className={TEXT_LINK}>
            go to sign in
          </Link>
          , where an unconfirmed account can ask for a new confirmation email.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-700 text-center">
        {type === 'recovery'
          ? 'Continue to choose a new password for your Squiggly account.'
          : 'Confirm that this email address is yours to finish creating your Squiggly account.'}
      </p>
      <button type="button" onClick={redeem} disabled={busy} className={PRIMARY_BUTTON}>
        {busy ? 'One moment...' : type === 'recovery' ? 'Continue' : 'Confirm email address'}
      </button>
    </div>
  );
}
