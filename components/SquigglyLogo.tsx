import Image from 'next/image';

// Trimmed wordmark in /public is 1200x166.
const LOGO_WIDTH = 1200;
const LOGO_HEIGHT = 166;
// Symbol only, also in /public
const SYMBOL_WIDTH = 1200;
const SYMBOL_HEIGHT = 332;

interface SquigglyLogoProps {
  /** Rendered height in px; width follows the logo's aspect ratio. */
  height?: number;
  className?: string;
  priority?: boolean;
}

export default function SquigglyLogo({ height = 28, className, priority = true }: SquigglyLogoProps) {
  return (
    <>
      <Image
        src="/squiggly-logo.png"
        alt="Squiggly"
        width={Math.round((height * LOGO_WIDTH) / LOGO_HEIGHT)}
        height={height}
        priority={priority}
        className={`dark:hidden ${className ?? ''}`}
      />
      {/* The wordmark is dark ink, so on dark surfaces the symbol is paired with light text */}
      <span className={`hidden dark:inline-flex items-center ${className ?? ''}`} style={{ gap: height * 0.28 }}>
        <Image
          src="/squiggly-symbol.png"
          alt=""
          width={Math.round((height * 0.72 * SYMBOL_WIDTH) / SYMBOL_HEIGHT)}
          height={Math.round(height * 0.72)}
          priority={priority}
        />
        <span className="font-bold tracking-tight text-white" style={{ fontSize: height * 0.86, lineHeight: 1 }}>
          Squiggly
        </span>
      </span>
    </>
  );
}
