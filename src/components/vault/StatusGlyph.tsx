import type { StatusTone } from '../../core/promptVaultTypes';

interface StatusGlyphProps {
  tone: StatusTone;
  size?: number;
}

export function StatusGlyph({ tone, size = 16 }: StatusGlyphProps) {
  if (tone === 'ideas') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#8C8C96]"
      >
        <circle
          cx="8"
          cy="8"
          r="5.75"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeDasharray="2 2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (tone === 'research') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#52525A]"
      >
        <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.75" />
      </svg>
    );
  }

  if (tone === 'outline') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#08080A]"
      >
        <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8 8 L8 3.2 A4.8 4.8 0 0 1 12.8 8 Z" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#000000]"
    >
      <circle cx="8" cy="8" r="5.75" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M5.4 8.2 L7.1 9.9 L10.7 6.3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
