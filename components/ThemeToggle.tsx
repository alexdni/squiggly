'use client';

import { useEffect, useState } from 'react';

// Light / dark / follow-the-system switch. The choice is kept in localStorage and applied as a
// `dark` class on <html>; app/layout.tsx applies it before first paint. Pages opt in with `dark:`
// styles, so a page without them simply stays light.

type Theme = 'system' | 'light' | 'dark';
const KEY = 'squiggly-theme';
const ORDER: Theme[] = ['system', 'light', 'dark'];
const LABEL: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' };

function apply(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

const ICON: Record<Theme, React.ReactNode> = {
  system: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5h16v11H4zM9 20h6M12 16v4" />,
  light: (
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4V2m0 20v-2m8-8h2M2 12h2m13.7-5.7 1.4-1.4M4.9 19.1l1.4-1.4m0-11.4L4.9 4.9m14.2 14.2-1.4-1.4M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
  ),
  dark: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />,
};

export default function ThemeToggle() {
  // Rendered as "system" on the server; the saved choice is read after mount
  const [theme, setTheme] = useState<Theme>('system');

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') setTheme(saved);
  }, []);

  useEffect(() => {
    if (theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [theme]);

  const next = () => {
    const to = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
    setTheme(to);
    try {
      if (to === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, to);
    } catch {
      // storage blocked: the choice lasts for this page only
    }
    apply(to);
  };

  return (
    <button
      type="button"
      onClick={next}
      title="Change theme"
      aria-label={`Theme: ${LABEL[theme]}. Change theme`}
      className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-2.5 py-2 text-sm text-gray-800 hover:bg-gray-50 dark:border-night-700 dark:text-gray-200 dark:hover:bg-night-800"
    >
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        {ICON[theme]}
      </svg>
      <span className="hidden sm:inline">{LABEL[theme]}</span>
    </button>
  );
}
