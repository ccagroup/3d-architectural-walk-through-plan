"use client";
import type { Residence } from "@/data/schema";
import { areaSqm, areaSqFt, bedroomCount } from "@/data/schema";
import { DESIGNER } from "@/data/brand";
import { FrontElevation, PlanThumb } from "@/components/Drawings";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI"];
const WORD = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const roofName = (r: Residence) => (r.roof.type === "hip" ? "Hip roof" : r.roof.type === "gable" ? "Gable roof" : "Flat roof");

interface Props { residences: Residence[]; customIds: Set<string>; onOpen: (id: string) => void; onNew: () => void; onEdit: (id: string) => void; onRemove: (id: string) => void }

export default function MonographIndex({ residences, customIds, onOpen, onNew, onEdit, onRemove }: Props) {
  const n = residences.length;
  return (
    <main className="min-h-screen bg-alabaster text-charcoal">
      <header className="sticky top-0 z-20 flex items-center justify-between px-5 md:px-10 h-16 bg-alabaster/90 backdrop-blur border-b border-hairline">
        <span className="spec text-charcoal/70">Atelier Residences <span className="text-bronze">· Designed by {DESIGNER}</span></span>
        <nav className="flex items-center gap-6">
          <a href="#plates" className="spec hidden sm:block hover:text-bronze transition-colors">The Plates</a>
          <button onClick={onNew} className="spec px-4 py-2 border border-hairline hover:border-bronze hover:text-bronze transition-colors">+ Add Residence</button>
        </nav>
      </header>

      <section className="px-5 md:px-10 pt-16 md:pt-28 pb-14 md:pb-24 max-w-[1400px] mx-auto">
        <p className="spec text-bronze mb-6">A Monograph · Volume I</p>
        <h1 className="title text-6xl md:text-[9rem] leading-[0.92] tracking-tight">The<br />Residences</h1>
        <div className="mt-10 md:mt-14 grid md:grid-cols-12 gap-8 items-end">
          <p className="md:col-span-6 title text-2xl md:text-3xl leading-snug text-charcoal/80">{WORD[n] ?? n} family houses, drawn to the metre and made to be walked through, one room at a time.</p>
          <p className="md:col-span-4 md:col-start-9 text-[13px] leading-relaxed text-charcoal/60">Each residence is generated from its architectural plan. Step through the front door, move with the scroll wheel, look around by dragging, and repaint any wall, floor or cabinet to try your own palette.</p>
        </div>
        <div className="mt-14 h-px bg-charcoal/15" />
        <div className="mt-4 flex gap-8 spec text-charcoal/50"><span>{n} Residences</span><span>{residences.reduce((s, r) => s + bedroomCount(r), 0)} Bedrooms</span><span className="hidden sm:inline">Scroll to explore ↓</span></div>
      </section>

      <section id="plates" className="px-5 md:px-10 pb-24 max-w-[1400px] mx-auto grid md:grid-cols-2 gap-x-10 gap-y-20">
        {residences.map((r, i) => (
          <article key={r.id} className="group">
            <div className="flex items-baseline justify-between mb-3">
              <p className="spec text-bronze">Plate {ROMAN[i] ?? i + 1} · Residence {r.number}{customIds.has(r.id) && <span className="ml-3 text-charcoal/50">Custom</span>}</p>
              <p className="spec text-charcoal/40">{r.footprint.w.toFixed(1)} × {r.footprint.d.toFixed(1)} m</p>
            </div>
            <button onClick={() => onOpen(r.id)} className="block w-full text-left" aria-label={`Walk through ${r.title}`}>
              <div className="relative bg-travertine/55 border border-hairline overflow-hidden transition-colors duration-500 group-hover:bg-travertine/80">
                <div className="px-6 pt-10 pb-0 h-[260px] md:h-[300px] flex items-end"><FrontElevation r={r} /></div>
                <span className="absolute right-4 top-4 spec bg-charcoal text-alabaster px-3 py-1.5 opacity-0 group-hover:opacity-100 transition-opacity">Walk the house →</span>
              </div>
            </button>
            <div className="mt-6 grid grid-cols-5 gap-6">
              <div className="col-span-3">
                <h2 className="title text-3xl md:text-4xl leading-tight">{r.title}</h2>
                <p className="mt-2 text-[13px] text-charcoal/60 leading-relaxed">{r.style}</p>
                <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 spec">
                  <div><dt className="text-charcoal/40">Bedrooms</dt><dd className="mt-0.5">{bedroomCount(r)}</dd></div>
                  <div><dt className="text-charcoal/40">Area</dt><dd className="mt-0.5">{areaSqm(r)} m² · {areaSqFt(r).toLocaleString()} ft²</dd></div>
                  <div><dt className="text-charcoal/40">Roof</dt><dd className="mt-0.5">{roofName(r)}</dd></div>
                  <div><dt className="text-charcoal/40">Aspect</dt><dd className="mt-0.5">{r.orientation}</dd></div>
                </dl>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button onClick={() => onOpen(r.id)} className="spec px-5 py-3 bg-charcoal text-alabaster hover:bg-bronze transition-colors">Walk through</button>
                  {customIds.has(r.id) && <>
                    <button onClick={() => onEdit(r.id)} className="spec px-4 py-3 border border-hairline hover:border-bronze hover:text-bronze transition-colors">Edit plan</button>
                    <button onClick={() => { if (confirm(`Remove ${r.title}?`)) onRemove(r.id); }} className="spec px-4 py-3 text-charcoal/50 hover:text-charcoal transition-colors">Remove</button>
                  </>}
                </div>
              </div>
              <div className="col-span-2 self-start border border-hairline bg-white/40 p-2"><PlanThumb r={r} /></div>
            </div>
          </article>
        ))}

        <article className="flex flex-col">
          <div className="flex items-baseline justify-between mb-3"><p className="spec text-bronze">Plate {ROMAN[n] ?? n + 1} · Your design</p></div>
          <button onClick={onNew} className="flex-1 min-h-[360px] border border-dashed border-charcoal/30 hover:border-bronze hover:bg-travertine/30 transition-colors flex flex-col items-center justify-center text-center px-8">
            <span className="title text-7xl text-bronze leading-none">+</span>
            <span className="title text-3xl mt-4">Add a residence</span>
            <span className="mt-3 text-[13px] text-charcoal/60 max-w-[340px] leading-relaxed">Draw your floor plan on a grid (or trace an uploaded one) and the house is built in 3D with doors, windows, furniture and a walkthrough.</span>
          </button>
        </article>
      </section>

      <footer className="border-t border-hairline px-5 md:px-10 py-8 flex flex-wrap gap-4 justify-between spec text-charcoal/50 max-w-[1400px] mx-auto">
        <span>Atelier Residences — Architectural Monograph</span><span>Designed by {DESIGNER}</span>
      </footer>
    </main>
  );
}
