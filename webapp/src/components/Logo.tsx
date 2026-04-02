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
  const sources = {
    full: { light: '/branding/full_white.svg', dark: '/branding/full_black.svg', ratio: 343 / 188 },
    wordmark: { light: '/branding/wordmark_white.svg', dark: '/branding/wordmark_black.svg', ratio: 343 / 170 },
    icon: { light: '/branding/icon_white.svg', dark: '/branding/icon_black.svg', ratio: 648 / 652 },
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
