/** Маленькі круглі прапорці валют (SVG, однаково виглядають на Windows, Mac і телефоні). */
export function Flag({ code, size = 28 }: { code: 'USD' | 'EUR' | 'RON'; size?: number }) {
  const id = `flag-clip-${code}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="flag">
      <defs>
        <clipPath id={id}>
          <circle cx="16" cy="16" r="16" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        {code === 'USD' && (
          <>
            <rect width="32" height="32" fill="#fff" />
            {[0, 2, 4, 6, 8, 10, 12].map((i) => (
              <rect key={i} y={i * (32 / 13)} width="32" height={32 / 13} fill="#b22234" />
            ))}
            <rect width="16" height={(32 / 13) * 7} fill="#3c3b6e" />
            {[3, 8, 13].map((x) => [3, 8, 13].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" fill="#fff" />))}
          </>
        )}
        {code === 'EUR' && (
          <>
            <rect width="32" height="32" fill="#003399" />
            {Array.from({ length: 12 }, (_, i) => {
              const a = (i / 12) * Math.PI * 2;
              return <circle key={i} cx={16 + 9 * Math.cos(a)} cy={16 + 9 * Math.sin(a)} r="1.5" fill="#ffcc00" />;
            })}
          </>
        )}
        {code === 'RON' && (
          <>
            <rect width="11" height="32" fill="#002b7f" />
            <rect x="11" width="10" height="32" fill="#fcd116" />
            <rect x="21" width="11" height="32" fill="#ce1126" />
          </>
        )}
      </g>
      <circle cx="16" cy="16" r="15.5" fill="none" stroke="rgba(0,0,0,0.12)" />
    </svg>
  );
}
