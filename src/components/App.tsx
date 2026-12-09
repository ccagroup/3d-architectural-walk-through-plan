"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { residences as builtIn } from "@/data/residences";
import type { Residence } from "@/data/schema";
import { generateResidence, type Draft } from "@/lib/generate";
import { loadDrafts, saveDrafts, saveImage } from "@/lib/customStore";
import Experience from "@/components/Experience";
import MonographIndex from "@/components/MonographIndex";
import AddResidencePanel from "@/components/ui/AddResidencePanel";

const readHash = () => (typeof window === "undefined" ? "" : decodeURIComponent(window.location.hash.replace(/^#\/?/, "")));

export default function App() {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState("");                 // "" = index, otherwise a residence id
  const [panel, setPanel] = useState<{ draft: Draft | null } | null>(null);

  useEffect(() => { setDrafts(loadDrafts()); setRoute(readHash()); setReady(true); const h = () => setRoute(readHash()); window.addEventListener("hashchange", h); return () => window.removeEventListener("hashchange", h); }, []);

  const all: Residence[] = useMemo(() => {
    const n0 = builtIn.length, out = [...builtIn];
    drafts.forEach((d, i) => { try { out.push(generateResidence(d, String(n0 + i + 1).padStart(2, "0"))); } catch { /* skip a broken draft */ } });
    return out;
  }, [drafts]);

  const go = useCallback((id: string) => { window.location.hash = id ? `/${id}` : ""; if (!id) history.replaceState(null, "", window.location.pathname); setRoute(id); }, []);
  const customIds = useMemo(() => new Set(drafts.map((d) => d.id)), [drafts]);

  const save = (d: Draft) => {
    const next = drafts.some((x) => x.id === d.id) ? drafts.map((x) => (x.id === d.id ? d : x)) : [...drafts, d];
    setDrafts(next); saveDrafts(next); setPanel(null); go(d.id);
  };
  const remove = (id: string) => { const next = drafts.filter((d) => d.id !== id); setDrafts(next); saveDrafts(next); saveImage(id, null); if (route === id) go(""); };

  if (!ready) return null;
  const current = all.find((r) => r.id === route);
  return (
    <>
      {current
        ? <Experience key="walk" residences={all} resId={current.id} onPick={go} onHome={() => go("")} onNew={() => setPanel({ draft: null })} onEdit={customIds.has(current.id) ? () => setPanel({ draft: drafts.find((d) => d.id === current.id)! }) : undefined} />
        : <MonographIndex residences={all} customIds={customIds} onOpen={go} onNew={() => setPanel({ draft: null })} onEdit={(id) => setPanel({ draft: drafts.find((d) => d.id === id)! })} onRemove={remove} />}
      {panel && <AddResidencePanel initial={panel.draft} existing={all} onClose={() => setPanel(null)} onSave={save} onDelete={panel.draft ? () => { remove(panel.draft!.id); setPanel(null); } : undefined} />}
    </>
  );
}
