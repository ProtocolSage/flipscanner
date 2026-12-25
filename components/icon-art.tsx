/** The swing tag from the results screen, drawn for the home-screen icon. */
export function IconArt({ size }: { size: number }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', background: '#0e1430' }}>
      <svg width={size} height={size} viewBox="0 0 100 100">
        <g transform="translate(-6 6) rotate(-45 50 50)">
          <path d="M34 28 H88 V72 H34 L16 58 V42 Z" fill="#f6bb42" />
          <circle cx="30" cy="50" r="4.5" fill="#0e1430" />
          <path d="M46 50 H78 M46 40 H70 M46 60 H64" stroke="#0e1430" strokeWidth={4} strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}
