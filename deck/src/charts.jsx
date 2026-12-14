import { useState } from "react";

/* Colors validated for color-vision deficiency (see GUIDE). Fixed per method, never by rank. */
export const COLORS = {
  cot: "#c77d0a",
  pal: "#4453c4",
  toc: "#00968a",
  tora: "#8a3f8f",
};

/* Vertical grouped bars with optional 95% CI whiskers.
   groups: [{ label, items: [{ label, value, lo, hi, color, projected, tip }] }] */
export function Bars({ groups, width = 1180, height = 320, max = 1, unit = "%" }) {
  const [tip, setTip] = useState(null);
  const padL = 56, padB = 46, padT = 28;
  const plotW = width - padL - 10, plotH = height - padB - padT;
  const gw = plotW / groups.length;
  const most = Math.max(...groups.map((g) => g.items.length));
  const bw = Math.min(78, (gw - 50) / most - 8);
  const y = (v) => padT + plotH * (1 - v / max);
  const fmt = (v) => (unit === "%" ? (v * 100).toFixed(1) : v);
  return (
    <div className="chart" onMouseLeave={() => setTip(null)}>
      <svg width={width} height={height} role="img">
        <defs>
          <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#ffffff" />
            <line x1="0" y1="0" x2="0" y2="8" stroke="#00968a" strokeWidth="4" />
          </pattern>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t} className="axis">
            <line className="grid" x1={padL} x2={width - 10} y1={y(t * max)} y2={y(t * max)} />
            <text x={padL - 8} y={y(t * max) + 5} textAnchor="end">{unit === "%" ? `${t * max * 100}%` : t * max}</text>
          </g>
        ))}
        {groups.map((g, gi) => {
          const x0 = padL + gi * gw + (gw - g.items.length * (bw + 8)) / 2;
          return (
            <g key={g.label}>
              {g.items.map((it, i) => {
                const x = x0 + i * (bw + 8);
                const top = y(it.value);
                return (
                  <g key={it.label}>
                    <path fill={it.projected ? "url(#hatch)" : it.color} stroke={it.projected ? it.color : "none"} strokeWidth={it.projected ? 2 : 0}
                      strokeDasharray={it.projected ? "5 3" : undefined}
                      d={`M${x},${y(0)} V${top + 4} q0,-4 4,-4 H${x + bw - 4} q4,0 4,4 V${y(0)} Z`}
                      onMouseMove={(e) => setTip({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY, t: it.tip ?? `${it.label}: ${fmt(it.value)}` })} />
                    {it.lo != null && (
                      <g stroke="#1c2434" strokeWidth="1.5">
                        <line x1={x + bw / 2} x2={x + bw / 2} y1={y(it.hi)} y2={y(it.lo)} />
                        <line x1={x + bw / 2 - 6} x2={x + bw / 2 + 6} y1={y(it.hi)} y2={y(it.hi)} />
                        <line x1={x + bw / 2 - 6} x2={x + bw / 2 + 6} y1={y(it.lo)} y2={y(it.lo)} />
                      </g>
                    )}
                    <text className="val" x={x + bw / 2} y={y(it.hi ?? it.value) - 7} textAnchor="middle">
                      {fmt(it.value)}{it.projected ? "*" : ""}
                    </text>
                    <text className="lab" x={x + bw / 2} y={y(0) + 19} textAnchor="middle">{it.label}</text>
                  </g>
                );
              })}
              <text className="lab" x={padL + gi * gw + gw / 2} y={height - 4} textAnchor="middle" fontWeight="800">{g.label}</text>
            </g>
          );
        })}
        <line className="base" x1={padL} x2={width - 10} y1={y(0)} y2={y(0)} />
      </svg>
      {tip && <div className="tip" style={{ left: tip.x + 12, top: tip.y - 30 }}>{tip.t}</div>}
    </div>
  );
}

/* Horizontal bars: rows [{ label, value, color, note }], values 0..max */
export function HBars({ rows, width = 620, max = 0.4, barH = 30, labelW = 210 }) {
  const [tip, setTip] = useState(null);
  const plotW = width - labelW - 70;
  const height = rows.length * (barH + 12) + 26;
  const x = (v) => labelW + (plotW * v) / max;
  return (
    <div className="chart" onMouseLeave={() => setTip(null)}>
      <svg width={width} height={height} role="img">
        {[0, max / 2, max].map((t) => (
          <g key={t} className="axis">
            <line className="grid" x1={x(t)} x2={x(t)} y1={0} y2={height - 22} />
            <text x={x(t)} y={height - 4} textAnchor="middle">{Math.round(t * 100)}%</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const yy = i * (barH + 12) + 4;
          return (
            <g key={r.label}>
              <text className="lab" x={labelW - 10} y={yy + barH / 2 + 5} textAnchor="end">{r.label}</text>
              <path fill={r.color} d={`M${x(0)},${yy} H${x(r.value) - 4} q4,0 4,4 V${yy + barH - 4} q0,4 -4,4 H${x(0)} Z`}
                onMouseMove={(e) => setTip({ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY, t: r.note ?? `${r.label}: ${(r.value * 100).toFixed(1)}%` })} />
              <text className="val" x={x(r.value) + 8} y={yy + barH / 2 + 5}>{(r.value * 100).toFixed(1)}%</text>
            </g>
          );
        })}
      </svg>
      {tip && <div className="tip" style={{ left: tip.x + 12, top: tip.y - 30 }}>{tip.t}</div>}
    </div>
  );
}
