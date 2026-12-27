export function WorldCupGraphic({ className = '' }: { className?: string }) {
  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#0e261e] via-[#0b191a] to-[#1a1811] ${className}`}
      aria-hidden="true"
    >
      {/* Subtle pitch geometry */}
      <svg
        viewBox="0 0 400 300"
        className="w-full h-full object-cover opacity-90"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id="wcGlow" cx="50%" cy="46%" r="52%">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.28" />
            <stop offset="55%" stopColor="#10b981" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#0a1116" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="300" fill="url(#wcGlow)" />
        {/* Pitch turf stripes */}
        <g opacity="0.07" fill="#a7f3d0">
          <rect x="0" y="0" width="50" height="300" />
          <rect x="100" y="0" width="50" height="300" />
          <rect x="200" y="0" width="50" height="300" />
          <rect x="300" y="0" width="50" height="300" />
        </g>
        {/* Pitch center lines */}
        <g stroke="#d1fae5" strokeOpacity="0.18" strokeWidth="1.5" fill="none">
          <line x1="200" y1="0" x2="200" y2="300" />
          <circle cx="200" cy="145" r="76" />
          <circle cx="200" cy="145" r="4" fill="#d1fae5" fillOpacity="0.28" />
          <rect x="24" y="24" width="352" height="252" rx="4" />
        </g>
        {/* Minimalist World Trophy Silhouette */}
        <g transform="translate(200, 148)">
          <path
            d="M-26 68 L26 68 L20 52 L-20 52 Z"
            fill="#f59e0b"
            fillOpacity="0.88"
          />
          <path
            d="M-18 52 L-12 22 C-24 12 -30 -4 -24 -20 C-18 -34 -2 -44 0 -46 C2 -44 18 -34 24 -20 C30 -4 24 12 12 22 L18 52 Z"
            fill="#f59e0b"
            fillOpacity="0.2"
            stroke="#fbbf24"
            strokeWidth="2"
          />
          <circle
            cx="0"
            cy="-28"
            r="22"
            fill="#11221d"
            stroke="#fbbf24"
            strokeWidth="2.2"
          />
          {/* Classic football globe meridians */}
          <ellipse
            cx="0"
            cy="-28"
            rx="10"
            ry="22"
            fill="none"
            stroke="#fcd34d"
            strokeOpacity="0.65"
            strokeWidth="1.3"
          />
          <line
            x1="-21"
            y1="-28"
            x2="21"
            y2="-28"
            stroke="#fcd34d"
            strokeOpacity="0.65"
            strokeWidth="1.3"
          />
          <polygon
            points="0,-38 9,-31 6,-20 -6,-20 -9,-31"
            fill="#fbbf24"
            fillOpacity="0.7"
          />
        </g>
      </svg>
    </div>
  );
}
