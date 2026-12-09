import type { Residence } from "@/data/schema";
import { wallSegments, FLOOR_Y, TOP } from "@/lib/build";

/** Small line drawings generated from residence data (no images, no WebGL). */
export function PlanThumb({ r, stroke = "#1A1A1A" }: { r: Residence; stroke?: string }) {
  const W = r.footprint.w, D = r.footprint.d, p = 0.6;
  return (
    <svg viewBox={`${-p} ${-p} ${W + p * 2} ${D + p * 2 + 2.2}`} className="w-full h-auto" role="img" aria-label={`${r.title} floor plan`}>
      <rect x={r.porch.x} y={r.porch.y} width={r.porch.w} height={r.porch.d} fill="#E5E0D8" stroke={stroke} strokeOpacity=".35" strokeWidth=".06" strokeDasharray=".25 .2" />
      {r.rooms.map((m) => <rect key={m.id} x={m.x} y={m.y} width={m.w} height={m.d} fill={m.kind === "living" || m.kind === "dining" || m.kind === "kitchen" ? "#F1ECE2" : "#FBFAF7"} />)}
      {r.fixtures.map((f) => <rect key={f.id} x={f.x} y={f.y} width={f.w} height={f.d} fill="#9A7B56" fillOpacity=".3" />)}
      {wallSegments(r).map((g, i) => <line key={i} x1={g.axis === "h" ? g.a : g.c} y1={g.axis === "h" ? g.c : g.a} x2={g.axis === "h" ? g.b : g.c} y2={g.axis === "h" ? g.c : g.b} stroke={stroke} strokeWidth={g.ext ? 0.2 : 0.1} strokeLinecap="square" />)}
      {r.openings.map((o) => {
        const h = o.axis === "h"; const x1 = h ? o.x - o.width / 2 : o.x, x2 = h ? o.x + o.width / 2 : o.x, y1 = h ? o.y : o.y - o.width / 2, y2 = h ? o.y : o.y + o.width / 2;
        return <g key={o.id}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#F7F5F0" strokeWidth={0.24} /><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={o.kind === "window" ? "#9A7B56" : stroke} strokeWidth={o.kind === "window" ? 0.07 : 0.04} /></g>;
      })}
    </svg>
  );
}

/** Front (street) elevation in the house's own colours. */
export function FrontElevation({ r }: { r: Residence }) {
  const W = r.footprint.w, D = r.footprint.d, H = TOP, ro = r.roof, ov = ro.overhang, pitch = ((ro.pitchDeg ?? 26) * Math.PI) / 180;
  const ex = r.exterior, y = (v: number) => -v; // up is negative in SVG
  const rise = ro.type === "flat" ? (ro.parapet ?? 0.9) : Math.min(2.2, (Math.min(W, D) / 2) * Math.tan(pitch));
  const inset = Math.min(W / 2.4, rise / Math.tan(pitch));
  const entry = r.openings.find((o) => o.kind === "entry");
  const front = r.openings.filter((o) => o.axis === "h" && (o.kind === "window" || o.kind === "entry") && o.y > D - 1.6);
  const pad = 1.0;
  return (
    <svg viewBox={`${-ov - pad} ${y(H + rise) - 0.6} ${W + 2 * (ov + pad)} ${H + rise + 1.4}`} className="w-full h-auto" role="img" aria-label={`${r.title} front elevation`} preserveAspectRatio="xMidYMax meet">
      <rect x={-ov - pad - 1} y={0} width={W + 2 * (ov + pad) + 2} height={0.8} fill={ex.paving} fillOpacity=".5" />
      <rect x={0} y={y(FLOOR_Y)} width={W} height={FLOOR_Y} fill={ex.plinth} />
      <rect x={0} y={y(H)} width={W} height={H - FLOOR_Y} fill={ex.wall} />
      {ro.type === "hip" && <polygon points={`${-ov},${y(H)} ${W + ov},${y(H)} ${W - inset},${y(H + rise)} ${inset},${y(H + rise)}`} fill={ro.color} />}
      {ro.type === "gable" && (ro.ridgeAxis === "y"
        ? <polygon points={`${-ov},${y(H)} ${W + ov},${y(H)} ${W / 2},${y(H + Math.min(2.6, (W / 2) * Math.tan(pitch)))}`} fill={ro.color} />
        : <polygon points={`${-ov},${y(H)} ${W + ov},${y(H)} ${W - 0.4},${y(H + rise)} ${0.4},${y(H + rise)}`} fill={ro.color} />)}
      {ro.type === "flat" && <rect x={-ov} y={y(H + (ro.parapet ?? 0.9))} width={W + 2 * ov} height={(ro.parapet ?? 0.9) + 0.12} fill={ex.trim} stroke={ro.color} strokeWidth=".05" />}
      {ro.type === "hip" && ro.frontGable && <polygon points={`${ro.frontGable.x},${y(H)} ${ro.frontGable.x + ro.frontGable.w},${y(H)} ${ro.frontGable.x + ro.frontGable.w / 2},${y(H + (ro.frontGable.w / 2) * Math.tan(pitch))}`} fill={ex.accent ?? ex.trim} stroke={ro.color} strokeWidth=".14" />}
      {front.map((o) => o.kind === "entry"
        ? <rect key={o.id} x={o.x - o.width / 2} y={y(FLOOR_Y + (o.height ?? 2.4))} width={o.width} height={o.height ?? 2.4} fill={ex.doorColor} />
        : <g key={o.id}><rect x={o.x - o.width / 2 - 0.08} y={y(FLOOR_Y + (o.sill ?? 0.95) + 1.3 + 0.08)} width={o.width + 0.16} height={1.46} fill={ex.windowFrame} /><rect x={o.x - o.width / 2} y={y(FLOOR_Y + (o.sill ?? 0.95) + 1.3)} width={o.width} height={1.3} fill="#CFDDE6" /></g>)}
      {entry && r.porch.columns.length > 0 && r.porch.columns.map(([cx], i) => <rect key={i} x={cx - 0.12} y={y(H - 0.1)} width={0.24} height={H - FLOOR_Y - 0.1} fill={ex.trim} stroke={ex.plinth} strokeWidth=".03" />)}
      <line x1={-ov - pad - 1} x2={W + ov + pad + 1} y1={0} y2={0} stroke="#1A1A1A" strokeOpacity=".4" strokeWidth=".05" />
    </svg>
  );
}
