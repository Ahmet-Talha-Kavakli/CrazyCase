/**
 * Custom inline SVG logo for the Skin Bonanza header.
 * Crate icon + wordmark. No external dependencies, scales cleanly.
 */
export function SkinBonanzaLogo({ height = 28 }: { height?: number }) {
  return (
    <div className="inline-flex items-center gap-2.5" aria-label="Skin Bonanza">
      {/* Stylized crate icon */}
      <svg
        height={height}
        width={height * 1.05}
        viewBox="0 0 32 30"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.5))' }}
      >
        <defs>
          <linearGradient id="sb-crate-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#d4a44a" />
            <stop offset="0.5" stopColor="#a67828" />
            <stop offset="1" stopColor="#6e4d12" />
          </linearGradient>
          <linearGradient id="sb-crate-top" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f4d472" />
            <stop offset="1" stopColor="#b88a30" />
          </linearGradient>
        </defs>
        {/* Crate body */}
        <path
          d="M4 9 L16 4 L28 9 L28 24 L16 29 L4 24 Z"
          fill="url(#sb-crate-body)"
          stroke="#1a1208"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Crate top face */}
        <path
          d="M4 9 L16 4 L28 9 L16 14 Z"
          fill="url(#sb-crate-top)"
          stroke="#1a1208"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Side seam left */}
        <path d="M16 14 L16 29" stroke="#1a1208" strokeWidth="1.2" />
        {/* Latch */}
        <rect x="14" y="16" width="4" height="5" fill="#1a1208" rx="0.6" />
        <rect x="14.6" y="17" width="2.8" height="1.4" fill="#d4a44a" rx="0.3" />
        {/* Subtle highlight */}
        <path d="M5 10 L16 5.5" stroke="#f4d472" strokeWidth="0.8" opacity="0.6" />
      </svg>

      {/* Wordmark */}
      <div className="flex flex-col leading-none">
        <span
          className="text-[10px] font-bold uppercase tracking-[0.35em]"
          style={{
            color: '#d4a44a',
            textShadow: '0 1px 4px rgba(0,0,0,0.6)',
          }}
        >
          Skin
        </span>
        <span
          className="-mt-0.5 text-[20px] font-black uppercase tracking-[0.06em]"
          style={{
            color: '#ffffff',
            textShadow: '0 2px 8px rgba(0,0,0,0.7), 0 0 12px rgba(212,164,74,0.3)',
            fontStretch: 'condensed',
          }}
        >
          Bonanza
        </span>
      </div>
    </div>
  );
}
