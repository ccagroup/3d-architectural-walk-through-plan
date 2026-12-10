import { jsPDF } from "jspdf";
import type { Residence } from "@/data/schema";
import { wallSegments } from "@/lib/build";
import { DESIGNER } from "@/data/brand";
import { areaSqFt, areaSqm, bedroomCount } from "@/data/schema";
import { CABINET_FINISHES, FLOOR_FINISHES, ROOF_FINISHES, TRIM_FINISHES, WALL_FINISHES, facadeColor, pick, wallFinish, roofColor, roomFinish, trimColor, type Finishes } from "@/data/materials";

const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

/** Client dossier: cover + specification sheet, then the vector floor plan. (Elevations are added in a later step.) */
export function downloadDossier(r: Residence, f: Finishes) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const bg = () => { doc.setFillColor(...rgb("#F7F5F0")); doc.rect(0, 0, 297, 210, "F"); };
  const ink = () => doc.setTextColor(...rgb("#1A1A1A"));
  const bronze = () => doc.setTextColor(...rgb("#9A7B56"));

  bg(); bronze(); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text("ARCHITECTURAL DOSSIER", 20, 24, { charSpace: 1.2 });
  ink(); doc.setFont("times", "normal"); doc.setFontSize(40); doc.text(`Residence ${r.number}`, 20, 52);
  doc.setFontSize(22); doc.text(r.title, 20, 66);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(110);
  doc.text(r.style.toUpperCase(), 20, 76, { charSpace: 0.8 });
  const meta: [string, string][] = [["TOTAL AREA", `${areaSqm(r)} sq m  /  ${areaSqFt(r)} sq ft`], ["LOT FOOTPRINT", `${r.lot.w} × ${r.lot.d} m`], ["ORIENTATION", r.orientation], ["BEDROOMS", String(bedroomCount(r))], ["ROOF", r.roof.material]];
  meta.forEach(([k, v], i) => { const y = 100 + i * 12; doc.setDrawColor(210); doc.line(20, y - 6, 120, y - 6); doc.setFontSize(7); doc.setTextColor(120); doc.text(k, 20, y, { charSpace: 0.8 }); ink(); doc.setFontSize(9); doc.text(v, 120, y, { align: "right" }); });

  // specification sheet
  ink(); doc.setFont("times", "normal"); doc.setFontSize(22); doc.text("Material Specification Sheet", 160, 40);
  const rows: [string, string, string][] = [
    ["WALL FINISH", pick(WALL_FINISHES, f.wall).name, pick(WALL_FINISHES, f.wall).color],
    ["FLOORING", pick(FLOOR_FINISHES, f.floor).name, pick(FLOOR_FINISHES, f.floor).color],
    ["CABINETRY", pick(CABINET_FINISHES, f.cabinet).name, pick(CABINET_FINISHES, f.cabinet).color],
    ["EXTERIOR WALLS", f.facade === "estate" ? "Estate Original" : pick(WALL_FINISHES, f.facade).name, facadeColor(r, f)],
    ["ROOF", f.roof === "estate" ? "Estate Original" : pick(ROOF_FINISHES, f.roof).name, roofColor(r, f)],
    ["TRIM", f.trim === "estate" ? "Estate Original" : pick(TRIM_FINISHES, f.trim).name, trimColor(r, f)],
  ];
  rows.forEach(([k, name, col], i) => {
    const y = 58 + i * 17; doc.setFillColor(...rgb(col)); doc.setDrawColor(190); doc.rect(160, y - 8, 14, 14, "FD");
    doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(120); doc.text(k, 182, y - 3, { charSpace: 0.8 });
    ink(); doc.setFont("times", "normal"); doc.setFontSize(13); doc.text(name, 182, y + 4);
    doc.setFontSize(7); doc.setTextColor(140); doc.setFont("helvetica", "normal"); doc.text(col.toUpperCase(), 280, y + 4, { align: "right" });
  });

  // room-by-room finishes
  doc.addPage(); bg(); ink(); doc.setFont("times", "normal"); doc.setFontSize(22); doc.text("Room-by-Room Finishes", 20, 26);
  bronze(); doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.text("WHERE A ROOM DIFFERS FROM THE WHOLE-HOUSE SELECTION IT IS MARKED *; INDIVIDUAL WALLS ARE LISTED UNDER THE ROOM", 20, 33, { charSpace: 0.8 });
  const cols = [20, 78, 148, 218];
  doc.setTextColor(120); doc.setFontSize(7);
  ["ROOM", "WALLS", "FLOORING", "CABINETRY"].forEach((h, i) => doc.text(h, cols[i], 46, { charSpace: 0.8 }));
  doc.setDrawColor(190); doc.line(20, 49, 277, 49);
  r.rooms.forEach((m, i) => {
    const y = 58 + i * 14.5; ink(); doc.setFont("times", "normal"); doc.setFontSize(11); doc.text(m.name, cols[0], y);
    (["wall", "floor", "cabinet"] as const).forEach((k, c) => {
      const list = k === "wall" ? WALL_FINISHES : k === "floor" ? FLOOR_FINISHES : CABINET_FINISHES, id = roomFinish(f, m.id, k), sw = pick(list, id), custom = f.rooms[m.id]?.[k] !== undefined;
      if ((k === "floor" || k === "cabinet") && ["bath", "ensuite"].includes(m.kind) && k === "floor") { doc.setFontSize(8); doc.setTextColor(130); doc.text("Porcelain tile", cols[c + 1] + 9, y); return; }
      doc.setFillColor(...rgb(sw.color)); doc.setDrawColor(190); doc.rect(cols[c + 1], y - 4, 6, 6, "FD");
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(custom ? 154 : 60, custom ? 123 : 60, custom ? 86 : 60); doc.text(sw.name + (custom ? " *" : ""), cols[c + 1] + 9, y);
    });
    const ov = (["N", "S", "E", "W"] as const).filter((sd) => f.walls[`${m.id}:${sd}`]);
    if (ov.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(6); doc.setTextColor(154, 123, 86); doc.text(ov.map((sd) => `${sd} wall: ${pick(WALL_FINISHES, wallFinish(f, m.id, sd)).name}`).join("   ·   "), cols[0], y + 4); }
    doc.setDrawColor(228); doc.line(20, y + 6, 277, y + 6);
  });

  // plan page
  doc.addPage(); bg(); ink(); doc.setFont("times", "normal"); doc.setFontSize(22); doc.text("Ground Floor Plan", 20, 26);
  bronze(); doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.text("SCALE 1:100 (SCHEMATIC) · DIMENSIONS IN METRES", 20, 33, { charSpace: 0.8 });
  const W = r.footprint.w, D = r.footprint.d, sc = Math.min(240 / (W + 2), 135 / (D + 3.5)), ox = (297 - W * sc) / 2, oy = 45;
  const X = (v: number) => ox + v * sc, Y = (v: number) => oy + v * sc;
  r.rooms.forEach((m) => {
    doc.setDrawColor(...rgb("#1A1A1A")); doc.setLineWidth(0.7); doc.setFillColor(...rgb("#F7F5F0")); doc.rect(X(m.x), Y(m.y), m.w * sc, m.d * sc, "F");
    ink(); doc.setFont("times", "normal"); doc.setFontSize(m.w < 3 ? 8 : 10); doc.text(m.name, X(m.x + m.w / 2), Y(m.y + m.d / 2), { align: "center" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(5.5); doc.setTextColor(120); doc.text(`${m.w.toFixed(1)} × ${m.d.toFixed(1)}`, X(m.x + m.w / 2), Y(m.y + m.d / 2) + 4, { align: "center" });
  });
  wallSegments(r).forEach((g) => { doc.setDrawColor(...rgb("#1A1A1A")); doc.setLineWidth(g.ext ? 0.9 : 0.5); if (g.axis === "h") doc.line(X(g.a), Y(g.c), X(g.b), Y(g.c)); else doc.line(X(g.c), Y(g.a), X(g.c), Y(g.b)); });
  r.fixtures.forEach((fx) => { doc.setFillColor(...rgb("#E5DACB")); doc.setDrawColor(...rgb("#9A7B56")); doc.setLineWidth(0.2); doc.rect(X(fx.x), Y(fx.y), fx.w * sc, fx.d * sc, "FD"); });
  r.openings.forEach((o) => {
    const h = o.axis === "h", a = h ? [X(o.x - o.width / 2), Y(o.y), X(o.x + o.width / 2), Y(o.y)] : [X(o.x), Y(o.y - o.width / 2), X(o.x), Y(o.y + o.width / 2)];
    doc.setDrawColor(...rgb("#F7F5F0")); doc.setLineWidth(1.3); doc.line(a[0], a[1], a[2], a[3]);
    doc.setDrawColor(...rgb(o.kind === "window" ? "#9A7B56" : "#1A1A1A")); doc.setLineWidth(0.25); doc.line(a[0], a[1], a[2], a[3]);
  });
  doc.setDrawColor(120); doc.setLineWidth(0.2); doc.line(X(0), Y(D) + 14, X(W), Y(D) + 14); doc.setFontSize(7); doc.setTextColor(90); doc.text(`${W.toFixed(1)} m`, X(W / 2), Y(D) + 12, { align: "center" });
  doc.text("STREET · SOUTH", X(W / 2), Y(D) + 20, { align: "center", charSpace: 1.2 });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); doc.setTextColor(140); doc.text(`DESIGNED BY ${DESIGNER.toUpperCase()} · ATELIER RESIDENCES`, 20, 202, { charSpace: 0.8 }); doc.text(`${i} / ${pages}`, 277, 202, { align: "right" }); }
  doc.save(`Residence-${r.number}-Dossier.pdf`);
}
