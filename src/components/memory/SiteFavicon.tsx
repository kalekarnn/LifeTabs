import { useState } from 'react';

interface SiteFaviconProps {
  domain: string;
  faviconUrl?: string;
  size?: 'sm' | 'md';
}

export function SiteFavicon({ domain, faviconUrl, size = 'md' }: SiteFaviconProps) {
  const [failed, setFailed] = useState(false);
  const label = (domain.replace(/^www\./, '')[0] ?? '?').toUpperCase();

  const dimensions = size === 'sm' ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs';

  if (faviconUrl && !failed) {
    return (
      <div
        className={`${dimensions} rounded-lg border border-white/[0.08] bg-[#141724] flex items-center justify-center shrink-0 overflow-hidden`}
      >
        <img
          src={faviconUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-4 h-4 object-contain"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dimensions} rounded-lg border border-white/[0.08] bg-[#141724] font-mono font-semibold text-indigo-300 flex items-center justify-center shrink-0 select-none`}
    >
      {label}
    </div>
  );
}
