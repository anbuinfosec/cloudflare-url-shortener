interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Geometric AnbuSoft brand mark (interlocked stylized "A" monogram inside dark frame).
 */
export function BrandMark({ size = 28, className = '' }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill="#111827"
        stroke="#334155"
        strokeWidth="2.5"
      />
      <path
        d="M21 43L32 18L43 43"
        stroke="#748FFF"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M23.5 36.5H40.5"
        stroke="#F8FAFC"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <circle cx="32" cy="18" r="3" fill="#F8FAFC" />
    </svg>
  );
}

interface BrandLogoProps {
  markSize?: number;
  textClassName?: string;
  className?: string;
}

/**
 * Clean single-line AnbuSoft lockup for headers, sidebar, and auth views.
 */
export function BrandLogo({
  markSize = 26,
  textClassName = 'text-lg font-bold tracking-tight text-[#F8FAFC]',
  className = '',
}: BrandLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <BrandMark size={markSize} />
      <span className={textClassName}>AnbuSoft</span>
    </span>
  );
}
