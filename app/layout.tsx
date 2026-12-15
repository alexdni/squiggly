import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: {
    default: "Squiggly · EEG Assessment Platform",
    template: "%s · Squiggly",
  },
  description: "Open-source EEG analysis for 19-channel recordings: artifact cleaning, brain maps, coherence, microstates and age-matched z-scores against an open reference cohort",
  applicationName: "Squiggly",
};

export const viewport: Viewport = {
  themeColor: "#773DFF",
};

// Kept in step with components/ThemeToggle.tsx. A constant string: nothing user-supplied goes in.
const THEME_INIT = `try{var t=localStorage.getItem('squiggly-theme');if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Before first paint: apply the saved theme, or the system's when none is saved */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body className={inter.className}>
        {children}
        {/* Vercel Web Analytics and Speed Insights; these routes only exist on Vercel deployments */}
        <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
        <Script src="/_vercel/speed-insights/script.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
