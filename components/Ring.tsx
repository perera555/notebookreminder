"use client";

export function Ring({ pct, size = 96 }: { pct: number; size?: number }) {
  const r = 40;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className="shrink-0 -rotate-90">
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="10" />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke="var(--water)"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct / 100)}
        className="transition-all duration-700"
      />
      <text x="50" y="50" textAnchor="middle" dominantBaseline="central" className="rotate-90 fill-ink text-[20px] font-semibold" style={{ transformOrigin: "50px 50px" }}>
        {pct}%
      </text>
    </svg>
  );
}
