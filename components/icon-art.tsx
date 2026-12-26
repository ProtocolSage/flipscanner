/** A fluorescent price sticker with one corner peeling, on black. */
export function IconArt({ size }: { size: number }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', background: '#000000' }}>
      <svg width={size} height={size} viewBox="0 0 100 100">
        <g transform="rotate(-10 50 50)">
          <path d="M28 20 H72 A8 8 0 0 1 80 28 V58 L58 80 H28 A8 8 0 0 1 20 72 V28 A8 8 0 0 1 28 20 Z" fill="#ffe500" />
          <path d="M80 58 L58 80 V66 A8 8 0 0 1 66 58 Z" fill="#ffffff" />
          <path d="M36 66 V34 H62 M36 49 H55" stroke="#000000" strokeWidth="9" fill="none" />
        </g>
      </svg>
    </div>
  );
}
