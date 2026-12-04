'use client';

import { useEffect, useState } from 'react';

// One-click light / dark switch for the top bar. Until someone clicks it the app follows the
// system setting; a click saves the choice in localStorage. The theme is a `dark` class on
// <html>, applied before first paint by app/layout.tsx; the colours are in app/theme-dark.css.

const KEY = 'squiggly-theme';

const SUN = (
  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4V2m0 20v-2m8-8h2M2 12h2m13.7-5.7 1.4-1.4M4.9 19.1l1.4-1.4m0-11.4L4.9 4.9m14.2 14.2-1.4-1.4M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
);
const MOON = <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />;

export default function ThemeToggle() {
  // Unknown on the server; read from <html> after mount, where the layout script already set it
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    setDark(root.classList.contains('dark'));

    // With no saved choice, keep following the system while the page is open
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(KEY);
      } catch {
        // storage blocked
      }
      if (saved === 'light' || saved === 'dark') return;
      root.classList.toggle('dark', media.matches);
      setDark(media.matches);
    };
    media.addEventListener('change', onSystemChange);
    return () => media.removeEventListener('change', onSystemChange);
  }, []);

  const toggle = () => {
    const next = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', next);
    setDark(next);
    try {
      localStorage.setItem(KEY, next ? 'dark' : 'light');
    } catch {
      // storage blocked: the choice lasts for this page only
    }
  };

  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-300 text-gray-800 hover:bg-gray-50"
    >
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        {/* Shows where a click goes: the sun in dark mode, the moon in light */}
        {dark === null ? null : dark ? SUN : MOON}
      </svg>
    </button>
  );
}
