'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';

// Share one session (a recording and its analysis), or a whole project, with someone by email,
// view only. Shown from the project page and the analysis page, to owners and collaborators.

interface Share {
  id: string;
  email: string;
  shared_by: string;
  created_at: string;
}

interface ShareSessionModalProps {
  /** a session: its recording id. Leave out when sharing a project. */
  recordingId?: string;
  /** a whole project: its id */
  projectId?: string;
  /** the session's file name, or the project's name */
  filename: string;
  onClose: () => void;
}

type Notice = { tone: 'ok' | 'warn' | 'error'; text: string };

const NOTICE_STYLE: Record<Notice['tone'], string> = {
  ok: 'border-green-200 bg-green-50 text-green-900',
  warn: 'border-amber-300 bg-amber-50 text-amber-900',
  error: 'border-red-200 bg-red-50 text-red-800',
};

export default function ShareSessionModal({ recordingId, projectId, filename, onClose }: ShareSessionModalProps) {
  const noun = projectId ? 'project' : 'session';
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [shares, setShares] = useState<Share[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const endpoint = projectId ? `/api/projects/${projectId}/shares` : `/api/recordings/${recordingId}/shares`;

  const load = useCallback(async () => {
    try {
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error(String(res.status));
      setShares(((await res.json()) as { shares: Share[] }).shares);
    } catch {
      setShares([]);
      setNotice({ tone: 'error', text: `Could not load who this ${noun} is shared with.` });
    }
  }, [endpoint, noun]);

  useEffect(() => {
    load();
    inputRef.current?.focus();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const share = async (e: FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (!address) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: address }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        share?: Share;
        created?: boolean;
        emailSent?: boolean;
      };
      if (!res.ok || !data.share) {
        setNotice({ tone: 'error', text: data.error || `Could not share the ${noun}. Try again.` });
        return;
      }
      const to = data.share.email;
      if (!data.created) {
        setNotice({ tone: 'warn', text: `Already shared with ${to}. No new email was sent.` });
      } else if (data.emailSent) {
        setNotice({ tone: 'ok', text: `Shared. An email with a link is on its way to ${to}.` });
      } else {
        setNotice({
          tone: 'warn',
          text: `Shared with ${to}, but the email could not be sent. Let them know to sign in to Squiggly with that address.`,
        });
      }
      setEmail('');
      await load();
    } catch {
      setNotice({ tone: 'error', text: `Could not share the ${noun}. Try again.` });
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const remove = async (target: Share) => {
    setRemoving(target.id);
    setNotice(null);
    try {
      const res = await fetch(`${endpoint}?shareId=${encodeURIComponent(target.id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(String(res.status));
      setShares((list) => (list ?? []).filter((s) => s.id !== target.id));
      setNotice({ tone: 'ok', text: `${target.email} can no longer see this ${noun}.` });
    } catch {
      setNotice({ tone: 'error', text: `Could not stop sharing with ${target.email}. Try again.` });
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl"
      >
        <div className="mb-1 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-xl font-bold text-neuro-dark">
            Share {noun}
          </h2>
          <button onClick={onClose} aria-label="Close" className="text-2xl leading-none text-gray-500 hover:text-gray-800">
            ×
          </button>
        </div>
        <p className="mb-5 break-all text-sm text-gray-700">{filename}</p>

        <form onSubmit={share} className="mb-2 flex gap-2">
          <label htmlFor={`${titleId}-email`} className="sr-only">
            Email address to share with
          </label>
          <input
            ref={inputRef}
            id={`${titleId}-email`}
            type="email"
            required
            autoComplete="off"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:border-neuro-primary focus:outline-hidden focus:ring-2 focus:ring-neuro-primary/30"
          />
          <button
            type="submit"
            disabled={busy || !email.trim()}
            className="rounded-lg bg-neuro-primary px-5 py-2 font-medium text-white transition-colors hover:bg-neuro-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Sharing...' : 'Share'}
          </button>
        </form>
        <p className="mb-4 text-xs text-gray-600">
          {projectId
            ? 'They get an email with a link and can view every session in this project and its analysis, including file names and raw EEG, and any sessions added later. They cannot change or re-run anything, and do not see client details, comparisons or reports.'
            : 'They get an email with a link and can view this recording and its analysis, including the file name and raw EEG. They cannot change it, re-run it or see the rest of the project.'}{' '}
          If they have no Squiggly account yet, the link takes them to sign-up first.
        </p>

        {notice && (
          <div className={`mb-4 rounded-lg border px-3 py-2 text-sm ${NOTICE_STYLE[notice.tone]}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
            {notice.text}
          </div>
        )}

        <h3 className="mb-2 text-sm font-semibold text-gray-900">Shared with</h3>
        {shares === null ? (
          <p className="text-sm text-gray-600">Loading...</p>
        ) : shares.length === 0 ? (
          <p className="text-sm text-gray-600">Nobody yet.</p>
        ) : (
          <ul className="max-h-56 divide-y divide-gray-200 overflow-y-auto rounded-lg border border-gray-200">
            {shares.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-sm text-gray-900">{s.email}</div>
                  <div className="text-xs text-gray-500">Shared {new Date(s.created_at).toLocaleDateString()}</div>
                </div>
                <button
                  onClick={() => remove(s)}
                  disabled={removing === s.id}
                  className="shrink-0 text-sm font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                >
                  {removing === s.id ? 'Removing...' : 'Remove'}
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex justify-end">
          <button onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-800 hover:bg-gray-50">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
