"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import type { Residence } from "@/data/schema";
import { areaSqFt, areaSqm } from "@/data/schema";
import type { Finishes } from "@/data/materials";
import type { Item } from "@/lib/layout";
import PlanPreview from "@/components/PlanPreview";
import { downloadDossier } from "@/lib/dossier";

const Dollhouse = dynamic(() => import("@/components/scene/Dollhouse"), { ssr: false });

export default function BlueprintModal({ res, finishes, items, onClose }: { res: Residence; finishes: Finishes; items: Item[]; onClose: () => void }) {
  const [tab, setTab] = useState<"plan" | "doll">("plan");
  return (
    <div className="fixed inset-0 z-50 bg-alabaster flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 md:px-10 py-5 border-b border-hairline">
        <div>
          <p className="spec text-bronze">Residence {res.number} · Blueprints &amp; Download</p>
          <h2 className="title text-3xl">{res.title}</h2>
        </div>
        <div className="flex items-center gap-2">
          {([["plan", "2D CAD Floor Plan"], ["doll", "3D Dollhouse Cutaway"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`spec px-4 py-2 border transition-colors ${tab === k ? "border-bronze text-bronze" : "border-hairline text-charcoal/60 hover:text-charcoal"}`}>{l}</button>
          ))}
          <button onClick={() => downloadDossier(res, finishes)} className="spec px-4 py-2 bg-charcoal text-alabaster hover:bg-bronze transition-colors">Download Architectural Dossier</button>
          <button onClick={onClose} aria-label="Close" className="spec px-3 py-2 border border-hairline hover:border-charcoal transition-colors">Close ✕</button>
        </div>
      </div>
      <div className="flex-1 min-h-0 grid lg:grid-cols-[1fr_300px]">
        <div className="min-h-0 relative bg-travertine/30">
          {tab === "plan" ? <div className="h-full overflow-auto p-6 md:p-10 flex"><div className="m-auto w-full max-w-[980px] [&_svg]:max-h-[calc(100vh-230px)] [&_svg]:mx-auto"><PlanPreview r={res} /></div></div> : <Dollhouse res={res} finishes={finishes} items={items} />}
          {tab === "doll" && <p className="spec absolute bottom-4 left-6 text-charcoal/50">Drag to orbit · scroll to zoom</p>}
        </div>
        <aside className="hidden lg:block border-l border-hairline p-6 overflow-auto">
          <p className="spec text-bronze mb-4">Specification</p>
          <dl className="text-sm divide-y divide-[rgba(26,26,26,0.12)] border-y border-hairline">
            {[["Total area", `${areaSqm(res)} m² / ${areaSqFt(res)} ft²`], ["Lot", `${res.lot.w} × ${res.lot.d} m`], ["Orientation", res.orientation], ["Style", res.style]].map(([k, v]) => (
              <div key={k} className="py-3"><dt className="spec text-charcoal/50 mb-1">{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <p className="mt-6 text-xs leading-relaxed text-charcoal/60">The dossier PDF contains the cover, your material specification and the vector floor plan. Elevations and sections follow in a later step.</p>
        </aside>
      </div>
    </div>
  );
}
