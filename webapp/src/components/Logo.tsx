import Image from 'next/image';

/**
 * Displays the brand logo with automatic dark/light mode switching.
 *
 * variant="full"     → icon + wordmark (for login/signup)
 * variant="wordmark" → wordmark only (for navbar)
 * variant="icon"     → icon only
 */
export default function Logo({
  variant = 'full',
  height = 40,
  className = '',
}: {
  variant?: 'full' | 'wordmark' | 'icon';
  height?: number;
  className?: string;
}) {
  if (variant === 'icon') {
    return (
      <Image
        src="/branding/icon_no_bg.svg"
        alt="linea"
        height={height}
        width={height}
        className={className}
        priority
      />
    );
  }

  const sources = {
    full: { light: '/branding/full_black.svg', dark: '/branding/full_white.svg', ratio: 412 / 173 },
    wordmark: { light: '/branding/wordmark_black_no_bg.svg', dark: '/branding/wordmark_white_no_bg.svg', ratio: 248 / 75 },
  };

  const { light, dark, ratio } = sources[variant];
  const width = Math.round(height * ratio);

  return (
    <span className={`inline-flex ${className}`}>
      <Image
        src={light}
        alt="linea"
        height={height}
        width={width}
        className="block [html[data-theme=dark]_&]:hidden"
        priority
      />
      <Image
        src={dark}
        alt="linea"
        height={height}
        width={width}
        className="hidden [html[data-theme=dark]_&]:block"
        priority
      />
    </span>
  );
}
