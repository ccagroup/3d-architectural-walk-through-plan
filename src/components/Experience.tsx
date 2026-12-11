"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Lenis from "lenis";
import { isTouch } from "@/lib/perf";
import type { Residence } from "@/data/schema";
import { defaultFinishes, type Finishes } from "@/data/materials";
import { buildTour } from "@/lib/tour";
import type { LookState } from "@/components/scene/CameraRig";
import { DESIGNER } from "@/data/brand";
import FinishesDrawer from "@/components/ui/FinishesDrawer";
import BlueprintModal from "@/components/ui/BlueprintModal";
import { targetLabel } from "@/components/ui/FinishesDrawer";
import { defaultScope, type Scope, type Target } from "@/lib/selection";

const Scene = dynamic(() => import("@/components/scene/Scene"), { ssr: false });

interface Props { residences: Residence[]; resId: string; onPick: (id: string) => void; onHome: () => void; onNew: () => void; onEdit?: () => void }
export default function Experience({ residences, resId, onPick, onHome, onNew, onEdit }: Props) {
  const res = useMemo(() => residences.find((r) => r.id === resId) ?? residences[0], [residences, resId]);
  const tour = useMemo(() => buildTour(res), [res]);
  const [finishes, setFinishes] = useState<Finishes>(() => defaultFinishes(res));
  const [drawer, setDrawer] = useState(false);
  const [plan, setPlan] = useState(false);
  const [selection, setSelection] = useState<Target | null>(null);
  const [hover, setHover] = useState<Target | null>(null);
  const [scope, setScope] = useState<Scope>("wall");
  const [hud, setHud] = useState({ active: 0, callout: -1, p: 0 });

  const progress = useRef(0);
  const look = useRef<LookState>({ yaw: 0, pitch: 0, dragging: false });
  const lenis = useRef<Lenis | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [touch] = useState(isTouch);
  const pillNav = useRef<HTMLElement>(null);
  useEffect(() => { const n = pillNav.current, b = n?.querySelector<HTMLElement>('[data-active="true"]'); if (n && b) n.scrollTo({ left: b.offsetLeft - (n.clientWidth - b.clientWidth) / 2, behavior: "smooth" }); }, [hud.active]);

  useEffect(() => {
    const l = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 }); lenis.current = l;
    l.on("scroll", (e: Lenis) => { progress.current = e.limit > 0 ? Math.min(1, Math.max(0, e.scroll / e.limit)) : 0; });
    let id = 0; const raf = (t: number) => { l.raf(t); id = requestAnimationFrame(raf); }; id = requestAnimationFrame(raf);
    return () => { cancelAnimationFrame(id); l.destroy(); };
  }, []);

  useEffect(() => { lenis.current?.scrollTo(0, { immediate: true }); progress.current = 0; look.current.yaw = look.current.pitch = 0; setFinishes(defaultFinishes(res)); setSelection(null); setScope("wall"); setHover(null); }, [res]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") setSelection(null); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);
  useEffect(() => { if (plan) lenis.current?.stop(); else lenis.current?.start(); }, [plan]);

  useEffect(() => {
    const iv = setInterval(() => {
      const p = progress.current; let active = 0, best = 9;
      tour.stops.forEach((s, i) => { const d = Math.abs(s.at - p); if (d < best) { best = d; active = i; } });
      const callout = best < 0.022 && tour.stops[active].callout ? active : -1;
      setHud((h) => (h.active === active && h.callout === callout && Math.abs(h.p - p) < 0.004 ? h : { active, callout, p }));
    }, 90);
    return () => clearInterval(iv);
  }, [tour]);

  const jump = useCallback((at: number) => {
    const l = lenis.current; if (!l) return;
    const dist = Math.abs(at - progress.current);
    l.scrollTo(at * l.limit, { duration: Math.min(8, Math.max(2.2, dist * 22)), easing: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) });
  }, []);

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-ui]")) return;
    drag.current = { x: e.clientX, y: e.clientY }; look.current.dragging = true;
    const move = (ev: PointerEvent) => {
      if (!drag.current) return; const dx = ev.clientX - drag.current.x, dy = ev.clientY - drag.current.y; drag.current = { x: ev.clientX, y: ev.clientY };
      if (ev.pointerType === "touch") { look.current.yaw += dx * 0.006; return; }   // vertical swipes belong to the page (walking)
      look.current.yaw += dx * 0.005; look.current.pitch = Math.max(-1.2, Math.min(1.2, look.current.pitch + dy * 0.004));
    };
    const up = () => { drag.current = null; look.current.dragging = false; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  const onSelect = useCallback((t: Target | null) => { setSelection(t); if (t) { setScope(defaultScope(t.kind)); setDrawer(true); } }, []);

  const pills = tour.stops.map((s, i) => ({ s, i })).filter((x) => x.s.pill);
  const callout = hud.callout >= 0 ? tour.stops[hud.callout].callout : undefined;

  return (
    <>
      <div className={`fixed inset-0 ${touch ? "touch-pan-y" : "touch-none"} select-none ${hover ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}`} onPointerDown={onDown}>
        <Scene key={res.id} res={res} finishes={finishes} tour={tour} progress={progress} look={look} paused={plan} selection={selection} scope={scope} onSelect={onSelect} onHover={setHover} />
      </div>
      <div style={{ height: `${touch ? Math.max(560, Math.round(tour.length * 8)) : Math.max(900, Math.round(tour.length * 13))}lvh` }} aria-hidden />

      <div className="fixed inset-0 pointer-events-none z-10">
        <header className="absolute top-0 inset-x-0 h-[76px] px-3 sm:px-5 md:px-8 flex items-center justify-between gap-2 bg-gradient-to-b from-alabaster/90 to-alabaster/0">
          <div className="flex items-center gap-2 sm:gap-5 pointer-events-auto min-w-0" data-ui>
            <button onClick={onHome} className="spec text-charcoal/70 hidden sm:block hover:text-bronze transition-colors text-left" title="Back to the monograph index">← Index <span className="text-charcoal/30">|</span> Atelier Residences <span className="text-bronze">· Designed by {DESIGNER}</span></button>
            <nav className="flex items-center border border-hairline bg-alabaster/80 backdrop-blur">
              {residences.map((r) => (
                <button key={r.id} onClick={() => onPick(r.id)} className={`spec px-2.5 sm:px-4 py-2 transition-colors ${r.id === resId ? "bg-charcoal text-alabaster" : "hover:text-bronze"}`}>{r.number}</button>
              ))}
              <button onClick={onNew} title="Add a new residence from a floor plan" className="spec px-3 py-2 border-l border-hairline hover:text-bronze transition-colors">+</button>
            </nav>
            <span className="title text-xl hidden md:block">{res.title}</span>
          </div>
          <div className="flex items-center gap-2 pointer-events-auto shrink-0" data-ui>
            {onEdit && <button onClick={onEdit} className="spec px-4 py-2.5 border border-hairline bg-alabaster/85 backdrop-blur hover:border-bronze hover:text-bronze transition-colors">Edit Plan</button>}
            <button onClick={() => setPlan(true)} className="spec px-3 sm:px-4 py-2.5 border border-hairline bg-alabaster/85 backdrop-blur hover:border-bronze hover:text-bronze transition-colors"><span className="sm:hidden">Plan</span><span className="hidden sm:inline">View Floor Plan / 2D &amp; 3D</span></button>
          </div>
        </header>

        <div data-ui className="pointer-events-auto">
          <FinishesDrawer res={res} open={drawer} onToggle={() => setDrawer((v) => !v)} f={finishes} setF={setFinishes} selection={selection} scope={scope} setScope={setScope} clearSelection={() => setSelection(null)} />
        </div>

        <div className={`absolute left-5 md:left-8 bottom-[104px] max-w-[420px] transition-opacity duration-700 ${callout ? "opacity-100" : "opacity-0"}`}>
          {callout && (<div className="border-l border-bronze pl-4 bg-alabaster/55 backdrop-blur-sm py-2 pr-3"><p className="spec text-bronze">Residence {res.number}</p><p className="title text-3xl leading-tight">{callout.title}</p><p className="spec text-charcoal/65 mt-1 normal-case tracking-wide text-[11px]">{callout.detail}</p></div>)}
        </div>

        <p className={`absolute inset-x-0 ${touch ? "top-[128px] px-8" : "bottom-[80px]"} text-center spec text-charcoal/55 transition-opacity duration-700 ${hud.p < 0.01 ? "opacity-100" : "opacity-0"}`}>{touch ? "Swipe up to walk · Drag sideways to look · Tap a surface to customise" : "Scroll to walk · Drag to look · Click a surface to customise"}</p>

        <p className={`absolute inset-x-0 bottom-[78px] text-center transition-opacity duration-200 ${hover ? "opacity-100" : "opacity-0"}`}>
          {hover && <span className="spec inline-block bg-charcoal text-alabaster px-3 py-1.5">Click to customise · {targetLabel(res, hover)}</span>}
        </p>

        <nav ref={pillNav} data-ui className="pointer-events-auto absolute bottom-5 inset-x-0 mx-auto w-max max-w-[96vw] overflow-x-auto flex border border-hairline bg-alabaster/88 backdrop-blur">
          {pills.map(({ s, i }) => (
            <button key={s.id} data-active={hud.active === i} onClick={() => jump(s.at)} className={`spec px-4 py-3 whitespace-nowrap border-r border-hairline last:border-r-0 transition-colors ${hud.active === i ? "text-bronze" : "text-charcoal/70 hover:text-charcoal"}`}>{s.label}</button>
          ))}
        </nav>
      </div>

      {plan && <BlueprintModal res={res} finishes={finishes} items={tour.items} onClose={() => setPlan(false)} />}
    </>
  );
}
