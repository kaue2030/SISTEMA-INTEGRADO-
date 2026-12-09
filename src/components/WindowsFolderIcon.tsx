interface WindowsFolderIconProps {
  hasContent?: boolean;
  hasDedicatedChannel?: boolean;
  size?: number;
}

/**
 * Windows 11-inspired golden folder SVG with inner document preview flap
 * and green OneDrive/TeleDisco synced checkmark badge.
 */
export function WindowsFolderIcon({
  hasContent = true,
  hasDedicatedChannel = false,
  size = 76,
}: WindowsFolderIconProps) {
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size * 0.84 }}>
      <svg
        viewBox="0 0 88 74"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full drop-shadow-sm"
        aria-hidden="true"
      >
        {/* Back folder tab */}
        <path
          d="M6 12C6 8.68629 8.68629 6 12 6H31.1716C32.7629 6 34.289 6.63214 35.4142 7.75736L39.6569 12H76C79.3137 12 82 14.6863 82 18V60C82 63.3137 79.3137 66 76 66H12C8.68629 66 6 63.3137 6 60V12Z"
          fill="#E5A91A"
        />

        {/* Inner white document preview sheet (like Windows 11 OneDrive folders) */}
        {hasContent && (
          <g>
            <rect x="13" y="15" width="62" height="28" rx="3" fill="#F8FAFC" />
            <rect x="18" y="20" width="28" height="3.5" rx="1.5" fill="#CBD5E1" />
            <rect x="18" y="26" width="44" height="2.5" rx="1.25" fill="#E2E8F0" />
            <rect x="52" y="19" width="17" height="12" rx="2" fill="#CBD5E1" />
          </g>
        )}

        {/* Front folder flap */}
        <path
          d="M6 26C6 23.7909 7.79086 22 10 22H33.5C35.2 22 36.7 21.1 37.8 19.8L39.5 17.8C40.3 16.9 41.4 16.4 42.6 16.4H78C80.2091 16.4 82 18.1909 82 20.4V60C82 63.3137 79.3137 66 76 66H12C8.68629 66 6 63.3137 6 60V26Z"
          fill="url(#winFolderGrad)"
        />

        {/* Subtle highlight along top edge */}
        <path
          d="M7 25.5C7 24.1193 8.11929 23 9.5 23H33.5C35.4 23 37.1 22.1 38.3 20.7L40.1 18.6C40.7 17.9 41.6 17.5 42.6 17.5H77.5C79.433 17.5 81 19.067 81 21"
          stroke="#FFE885"
          strokeOpacity="0.65"
          strokeWidth="1.2"
        />

        <defs>
          <linearGradient id="winFolderGrad" x1="44" y1="16" x2="44" y2="66" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFD859" />
            <stop offset="1" stopColor="#F0B429" />
          </linearGradient>
        </defs>
      </svg>

      {/* Green Synced Checkmark Badge (bottom-left, matching OneDrive reference screenshot) */}
      <span
        title="Sincronizado en Central Nube"
        className="absolute -bottom-0.5 left-0 flex h-4 w-4 items-center justify-center rounded-full border border-black bg-[#10B981] text-white shadow"
      >
        <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M2.5 6.2L5 8.7L9.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>

      {/* Optional Dedicated Telegram Channel Badge (bottom-right) */}
      {hasDedicatedChannel && (
        <span
          title="Canal dedicado no Telegram"
          className="absolute -bottom-0.5 right-0 flex h-4 w-4 items-center justify-center rounded-full border border-black bg-white text-[8px] font-bold text-black shadow"
        >
          TG
        </span>
      )}
    </div>
  );
}
