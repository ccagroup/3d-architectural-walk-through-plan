import type { Residence, Opening } from "@/data/schema";
import { wallSegments } from "@/lib/build";

/**
 * Schematic SVG plan generated purely from residence data.
 * Step 1 checkpoint only — the full CAD plan (dimensions, swings, furniture, pins) arrives in Step 6.
 */
const S = 40; // px per metre
const PAD = 70;

function openingLine(o: Opening) {
  const h = o.axis === "h";
  const x1 = h ? o.x - o.width / 2 : o.x, x2 = h ? o.x + o.width / 2 : o.x;
  const y1 = h ? o.y : o.y - o.width / 2, y2 = h ? o.y : o.y + o.width / 2;
  return { x1: x1 * S, y1: y1 * S, x2: x2 * S, y2: y2 * S };
}

export default function PlanPreview({ r }: { r: Residence }) {
  const W = r.footprint.w * S, D = r.footprint.d * S;
  const pr = r.porch;
  return (
    <svg viewBox={`${-PAD} ${-PAD / 2} ${W + PAD * 2} ${D + PAD * 2 + 70}`} className="w-full h-auto" role="img" aria-label={`${r.title} plan`}>
      {/* porch */}
      <rect x={pr.x * S} y={pr.y * S} width={pr.w * S} height={pr.d * S} fill="#E5E0D8" stroke="#1A1A1A" strokeOpacity=".5" strokeDasharray="4 3" />
      {pr.columns.map(([cx, cy], i) => <circle key={i} cx={cx * S} cy={cy * S} r={5} fill="#1A1A1A" />)}
      {/* rooms */}
      {r.rooms.map((m) => (
        <g key={m.id}>
          <rect x={m.x * S} y={m.y * S} width={m.w * S} height={m.d * S} fill="#F7F5F0" />
          {(() => {
            const fit = (fs0: number) => m.name.length * fs0 * 0.47 <= m.w * S * 0.92, narrow = m.w < 1.7 || m.d < 1.3 || !fit(m.w < 3 ? 12 : 15), fs = narrow ? 9 : m.w < 3 ? 12 : 15;
            const cx = (m.x + m.w / 2) * S, cy = (m.y + m.d / 2) * S;
            const words = m.name.split(" "), lines = narrow && words.length > 1 ? words : [m.name];
            const y0 = cy - ((lines.length - 1) * (fs + 1)) / 2 - (narrow ? 0 : 2);
            return (
              <>
                <text textAnchor="middle" fontFamily="Cormorant Garamond, serif" fontSize={fs} fill="#1A1A1A">
                  {lines.map((l, i) => <tspan key={i} x={cx} y={y0 + i * (fs + 1)}>{l}</tspan>)}
                </text>
                {!narrow && <text x={cx} y={cy + 12} textAnchor="middle" fontFamily="Inter, sans-serif" fontSize={8.5} letterSpacing="1.2" fill="#1A1A1A" fillOpacity=".55">{m.w.toFixed(1)} × {m.d.toFixed(1)} M</text>}
              </>
            );
          })()}
        </g>
      ))}
      {/* walls (open-plan edges are not drawn) */}
      {wallSegments(r).map((g, i) => <line key={i} x1={(g.axis === "h" ? g.a : g.c) * S} y1={(g.axis === "h" ? g.c : g.a) * S} x2={(g.axis === "h" ? g.b : g.c) * S} y2={(g.axis === "h" ? g.c : g.b) * S} stroke="#1A1A1A" strokeWidth={g.ext ? 3.2 : 2.2} strokeLinecap="square" />)}
      {/* fixtures */}
      {r.fixtures.map((f) => <rect key={f.id} x={f.x * S} y={f.y * S} width={f.w * S} height={f.d * S} fill="#9A7B56" fillOpacity=".35" stroke="#9A7B56" />)}
      {/* openings: white gap + marker */}
      {r.openings.map((o) => {
        const l = openingLine(o);
        const gap = o.kind === "window" ? "#F7F5F0" : "#F7F5F0";
        return (
          <g key={o.id}>
            <line {...l} stroke={gap} strokeWidth={4.5} />
            <line {...l} stroke={o.kind === "window" ? "#9A7B56" : "#1A1A1A"} strokeWidth={o.kind === "window" ? 1.6 : 1} strokeDasharray={o.kind === "arch" ? "3 2" : undefined} />
          </g>
        );
      })}
      {/* street marker */}
      <text x={W / 2} y={D + 98} textAnchor="middle" fontFamily="Inter" fontSize={9} letterSpacing="3" fill="#1A1A1A" fillOpacity=".6">STREET · SOUTH</text>
    </svg>
  );
}
