/** The same drawing as the browser-tab icon, app/icon.svg. Its size follows the text around it. */
export function LogoMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={`inline-block size-[1.25em] shrink-0 ${className}`}>
      <rect width="32" height="32" rx="7" fill="#e94b20" /><path d="M7 10h18v4.5h-6.6V25h-4.8V14.5H7z" fill="#fff" /><path d="M18.4 25c0-4.4 2.4-7 6.6-7 0 4.4-2.4 7-6.6 7z" fill="#ffd2c2" />
    </svg>
  );
}

/** The company's line. Romanised Hindi, so screen readers are told the language. */
export const Tagline = ({ className = '' }: { className?: string }) => <p lang="hi-Latn" className={`font-semibold text-ink ${className}`}>Digital India ka <span className="text-brand-dark">digital restaurant.</span></p>;

export function Logo({ className = 'text-[27px]' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[.32em] align-middle leading-none font-extrabold tracking-[-0.035em] whitespace-nowrap text-ink ${className}`}>
      <LogoMark />
      <span className="sr-only">TableBloom</span>
      <span aria-hidden="true">Table<span className="text-brand-dark">Bl<span className="relative">o<svg viewBox="0 0 24 14" className="absolute bottom-[.58em] left-1/2 h-[.3em] w-[.5em] -translate-x-1/2"><path d="M12 14C5 14 1 9.5 1 2c7 0 11 4.5 11 12zM12 14c7 0 11-4.5 11-12-7 0-11 4.5-11 12z" className="fill-ok" /></svg></span>om</span></span>
    </span>
  );
}
