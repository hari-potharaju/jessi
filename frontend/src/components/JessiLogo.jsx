/**
 * Jessi the Frog — pink & green SVG logo.
 * Pink cowboy hat + pink bib, green frog with pink accents.
 * Four-leaf clover on the hat.
 */
export default function JessiLogo({ size = 40, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* ── Cowboy hat brim ── */}
      <ellipse cx="50" cy="30" rx="29" ry="7.5" fill="#f9a8d4" />
      {/* Hat crown — hot pink */}
      <rect x="33" y="7" width="34" height="25" rx="6" fill="#ec4899" />
      {/* Hat band — deep green stripe */}
      <rect x="33" y="25" width="34" height="5" rx="1" fill="#16a34a" />
      {/* Crown indent shading */}
      <rect x="39" y="7" width="22" height="5" rx="3" fill="#be185d" opacity="0.35" />

      {/* ── Four-leaf clover on hat ── */}
      {/* Stem */}
      <path d="M50 23 Q51 20 50 17" stroke="#15803d" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      {/* 4 leaves — circles arranged N/S/E/W around center */}
      <circle cx="50" cy="14" r="3.2" fill="#4ade80" />   {/* top */}
      <circle cx="50" cy="20" r="3.2" fill="#4ade80" />   {/* bottom */}
      <circle cx="46.8" cy="17" r="3.2" fill="#4ade80" /> {/* left */}
      <circle cx="53.2" cy="17" r="3.2" fill="#4ade80" /> {/* right */}
      {/* Center dot */}
      <circle cx="50" cy="17" r="2" fill="#16a34a" />
      {/* Leaf shine marks */}
      <circle cx="50" cy="13.2" r="1" fill="#bbf7d0" opacity="0.8" />
      <circle cx="46.2" cy="16.2" r="1" fill="#bbf7d0" opacity="0.8" />
      <circle cx="53.8" cy="16.2" r="1" fill="#bbf7d0" opacity="0.8" />

      {/* ── Frog head — green with pink tint ── */}
      <ellipse cx="50" cy="58" rx="28" ry="25" fill="#4ade80" />
      {/* Belly highlight — lighter green */}
      <ellipse cx="50" cy="64" rx="20" ry="16" fill="#86efac" opacity="0.5" />
      {/* Pink forehead blush */}
      <ellipse cx="50" cy="50" rx="14" ry="5" fill="#fce7f3" opacity="0.35" />

      {/* ── Eye bulges ── */}
      {/* Left */}
      <ellipse cx="35" cy="44" rx="9.5" ry="9" fill="#22c55e" />
      <ellipse cx="35" cy="44" rx="7.5" ry="7" fill="white" />
      <circle  cx="35" cy="44" r="4.2" fill="#1a1a2e" />
      <circle  cx="37" cy="42" r="1.4" fill="white" />
      {/* Right */}
      <ellipse cx="65" cy="44" rx="9.5" ry="9" fill="#22c55e" />
      <ellipse cx="65" cy="44" rx="7.5" ry="7" fill="white" />
      <circle  cx="65" cy="44" r="4.2" fill="#1a1a2e" />
      <circle  cx="67" cy="42" r="1.4" fill="white" />

      {/* ── Nostrils ── */}
      <ellipse cx="44.5" cy="57.5" rx="2" ry="1.5" fill="#16a34a" />
      <ellipse cx="55.5" cy="57.5" rx="2" ry="1.5" fill="#16a34a" />

      {/* ── Smile ── */}
      <path d="M 38 65 Q 50 76 62 65" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      <circle cx="38" cy="65" r="1.5" fill="#15803d" />
      <circle cx="62" cy="65" r="1.5" fill="#15803d" />

      {/* ── Cheek blush — pink ── */}
      <ellipse cx="29" cy="64" rx="6.5" ry="4.5" fill="#f9a8d4" opacity="0.65" />
      <ellipse cx="71" cy="64" rx="6.5" ry="4.5" fill="#f9a8d4" opacity="0.65" />

      {/* ── Bib — pink & green trim ── */}
      <path
        d="M 35 78 Q 50 96 65 78 Q 60 71 50 73 Q 40 71 35 78 Z"
        fill="#f9a8d4"
      />
      {/* Bib highlight */}
      <path
        d="M 40 79 Q 50 92 60 79 Q 55 74 50 75.5 Q 45 74 40 79 Z"
        fill="#fbcfe8"
        opacity="0.65"
      />
      {/* Green trim edge on bib */}
      <path
        d="M 35 78 Q 50 96 65 78"
        stroke="#16a34a"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
        opacity="0.5"
      />
      {/* Bib strings */}
      <path d="M 35 78 Q 27 74 30 69" stroke="#ec4899" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M 65 78 Q 73 74 70 69" stroke="#ec4899" strokeWidth="2" strokeLinecap="round" fill="none" />
      {/* Small clover on bib */}
      <circle cx="50" cy="84" r="2"   fill="#4ade80" opacity="0.9" />
      <circle cx="50" cy="80" r="2"   fill="#4ade80" opacity="0.9" />
      <circle cx="48" cy="82" r="2"   fill="#4ade80" opacity="0.9" />
      <circle cx="52" cy="82" r="2"   fill="#4ade80" opacity="0.9" />
      <circle cx="50" cy="82" r="1.2" fill="#16a34a" opacity="0.9" />
    </svg>
  )
}
