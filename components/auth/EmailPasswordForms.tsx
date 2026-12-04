'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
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
  // Only the share invitation is announced here; the other notices belong to the login page
  const sharedNotice = useSearchParams().get('notice') === 'shared' ? LOGIN_NOTICES.shared : null;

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
      {sharedNotice && !error && <Message tone="info">{sharedNotice.text}</Message>}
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

const LINK_DEAD = 'This link has expired or was already used.';

function DeadLink() {
  return (
    <div className="space-y-4">
      <Message tone="error">{LINK_DEAD}</Message>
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

/**
 * The page an emailed link opens. Nothing is redeemed until the form is submitted, in this
 * browser, by the person looking at it, and no session outlives the page: the link proves who
 * owns the address, not who is at this browser, so the user signs in afterwards.
 */
export function ConfirmEmailLink({ tokenHash, type }: { tokenHash: string | null; type: EmailLinkType | null }) {
  if (!tokenHash || !type) return <DeadLink />;
  return type === 'recovery' ? <ResetWithLink tokenHash={tokenHash} /> : <ConfirmAddress tokenHash={tokenHash} />;
}

function ConfirmAddress({ tokenHash }: { tokenHash: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [dead, setDead] = useState(false);

  const confirm = async () => {
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
      // Redeeming the link opens a session; close it whatever happens next.
      await supabase.auth.signOut({ scope: 'local' });
      if (error) {
        setDead(true);
        return;
      }
      router.replace('/login?notice=confirmed');
      router.refresh();
    } catch (err) {
      console.error(err);
      setDead(true);
    } finally {
      setBusy(false);
    }
  };

  if (dead) return <DeadLink />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-700 text-center">
        Confirm that this email address is yours to finish creating your Squiggly account.
      </p>
      <button type="button" onClick={confirm} disabled={busy} className={PRIMARY_BUTTON}>
        {busy ? 'One moment...' : 'Confirm email address'}
      </button>
    </div>
  );
}

/**
 * Sets a new password from a reset link in one step: the link is redeemed, the password changed
 * and the session closed inside the submit. If the server turns the password down after the link
 * is spent, the session is held for another try on this page only and closed when the page goes.
 */
function ResetWithLink({ tokenHash }: { tokenHash: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dead, setDead] = useState(false);
  const redeemed = useRef(false);

  useEffect(() => {
    const close = () => {
      if (redeemed.current) void createClient().auth.signOut({ scope: 'local' });
    };
    window.addEventListener('pagehide', close);
    return () => {
      window.removeEventListener('pagehide', close);
      close();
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
      if (!redeemed.current) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
        if (error) {
          await supabase.auth.signOut({ scope: 'local' });
          setDead(true);
          return;
        }
        redeemed.current = true;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setError(authErrorMessage(error));
        return;
      }
      await supabase.auth.signOut({ scope: 'local' });
      redeemed.current = false;
      router.replace('/login?notice=password-updated');
      router.refresh();
    } catch (err) {
      console.error(err);
      setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (dead) return <DeadLink />;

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
