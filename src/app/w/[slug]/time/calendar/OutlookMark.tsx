/** Outlook-Marke auf dem Verbinden-Knopf, im gleichen Maß wie das Google-Zeichen. */
export function OutlookMark({ size = 16, className }: { size?: number; className?: string }) {
  const cells = [21.2, 23.5, 25.8, 28.1].flatMap((x) => [12, 15, 18].map((y) => [x, y] as const));
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={className}>
      <rect x="16" y="5" width="15" height="22" rx="1.4" fill="#062844" />
      <rect x="16" y="5" width="15" height="5" rx="1.4" fill="#1490E0" />
      <rect x="16" y="8" width="15" height="2" fill="#1490E0" />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1.8" height="1.8" fill="#1490E0" />
      ))}
      <rect x="1" y="1" width="20" height="30" rx="2" fill="#0078D4" />
      <ellipse cx="11" cy="16" rx="5.4" ry="7.1" fill="none" stroke="#071525" strokeWidth="2.5" />
    </svg>
  );
}
