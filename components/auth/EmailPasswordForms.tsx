'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase-client';
import { DEFAULT_REDIRECT, safeRedirect } from '@/lib/safe-redirect';
import { MIN_PASSWORD_LENGTH, passwordProblem } from '@/lib/auth/password-policy';
import { authErrorMessage, EMAIL_NOT_CONFIRMED, LOGIN_NOTICES } from '@/lib/auth/auth-messages';
import { Field, Message, PRIMARY_BUTTON, TEXT_LINK } from './fields';

const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters.`;

/** Carries the post-login return path from one auth page to the next. */
function useReturnPath() {
  const redirectTo = safeRedirect(useSearchParams().get('redirect'));
  const query = redirectTo === DEFAULT_REDIRECT ? '' : `?redirect=${encodeURIComponent(redirectTo)}`;
  return { redirectTo, query };
}

function callbackUrl(returnPath: string) {
  return `${window.location.origin}/auth/callback?redirect=${encodeURIComponent(returnPath)}`;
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
        options: { emailRedirectTo: callbackUrl(redirectTo) },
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
        options: { emailRedirectTo: callbackUrl(redirectTo) },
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
        redirectTo: callbackUrl('/reset-password'),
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
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The emailed link signs the user in through /auth/callback before landing here.
  useEffect(() => {
    let cancelled = false;
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!cancelled) setSignedIn(Boolean(data.user));
      })
      .catch(() => {
        if (!cancelled) setSignedIn(false);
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
      const { error } = await createClient().auth.updateUser({ password });
      if (error) {
        setError(authErrorMessage(error));
        return;
      }
      router.push(DEFAULT_REDIRECT);
      router.refresh();
    } catch (err) {
      console.error(err);
      setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (signedIn === null) {
    return <p className="text-center text-sm text-gray-500">Checking your link...</p>;
  }

  if (!signedIn) {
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
