"use client";
import { useState } from "react";
import { wallFinish } from "@/data/materials";
import { CABINET_FINISHES, FLOOR_FINISHES, ROOF_FINISHES, TRIM_FINISHES, WALL_FAMILIES, WALL_FINISHES, pick, roomFinish, type Finishes, type RoomKey, type Swatch } from "@/data/materials";
import type { Residence } from "@/data/schema";
import { SIDES, SIDE_NAME, type Scope, type Side, type Target, type TargetKind } from "@/lib/selection";

const LISTS: Record<TargetKind, Swatch[]> = { wall: WALL_FINISHES, floor: FLOOR_FINISHES, cabinet: CABINET_FINISHES, roof: ROOF_FINISHES, trim: TRIM_FINISHES, facade: WALL_FINISHES };
const TITLES: Record<TargetKind, string> = { wall: "Wall Paint / Plaster", floor: "Flooring", cabinet: "Kitchen & Millwork", roof: "Roof", trim: "Trim & Columns", facade: "Exterior Walls" };
const ROOM_KINDS: TargetKind[] = ["wall", "floor", "cabinet"];
const GLOBAL: TargetKind[] = ["wall", "floor", "cabinet", "facade", "roof", "trim"];

export const targetLabel = (res: Residence, t: Target) => {
  const room = t.room ? res.rooms.find((r) => r.id === t.room)?.name : undefined;
  if (t.kind === "wall" && t.side) return `${room} · ${SIDE_NAME[t.side]} wall`;
  const what = { wall: "Walls", floor: "Flooring", cabinet: "Cabinetry", roof: "Roof", trim: "Trim & Columns", facade: "Exterior Walls" }[t.kind];
  return room ? `${room} · ${what}` : what;
};

export default function FinishesDrawer({ res, open, onToggle, f, setF, selection, scope, setScope, clearSelection }: {
  res: Residence; open: boolean; onToggle: () => void; f: Finishes; setF: (f: Finishes) => void; selection: Target | null; scope: Scope; setScope: (s: Scope) => void; clearSelection: () => void;
}) {
  const [tab, setTab] = useState<"finishes" | "spec">("finishes");
  const [showAll, setShowAll] = useState(false);

  const valueOf = (k: TargetKind, room?: string, side?: Side) => (k === "wall" && room && side ? wallFinish(f, room, side) : room && ROOM_KINDS.includes(k) ? roomFinish(f, room, k as RoomKey) : (f as unknown as Record<string, string>)[k]);
  const colour = (k: TargetKind, s: Swatch) => (s.id === "estate" ? (k === "roof" ? res.roof.color : res.exterior.trim) : s.color);
  const clearKey = (k: RoomKey) => Object.fromEntries(Object.entries(f.rooms).map(([id, o]) => { const { [k]: _drop, ...rest } = o; return [id, rest]; }));

  const applyGlobal = (k: TargetKind, id: string) => setF({ ...f, [k]: id, ...(ROOM_KINDS.includes(k) ? { rooms: clearKey(k as RoomKey) } : {}), ...(k === "wall" ? { walls: {} } : {}) });
  const roomWallsCleared = (room: string) => Object.fromEntries(Object.entries(f.walls).filter(([key]) => !key.startsWith(room + ":")));
  const applyTarget = (t: Target, id: string) => {
    if (t.kind === "wall" && t.room && t.side) {
      if (scope === "wall") setF({ ...f, walls: { ...f.walls, [`${t.room}:${t.side}`]: id } });
      else if (scope === "room") setF({ ...f, walls: roomWallsCleared(t.room), rooms: { ...f.rooms, [t.room]: { ...f.rooms[t.room], wall: id } } });
      else applyGlobal("wall", id);
    } else if (t.room && ROOM_KINDS.includes(t.kind) && scope === "room") setF({ ...f, rooms: { ...f.rooms, [t.room]: { ...f.rooms[t.room], [t.kind]: id } } });
    else applyGlobal(t.kind, id);
  };
  const resetWall = (t: Target) => { const { [`${t.room}:${t.side}`]: _d, ...rest } = f.walls; setF({ ...f, walls: rest }); };
  const resetRoomWalls = (room: string) => setF({ ...f, walls: roomWallsCleared(room) });
  const resetRoom = (t: Target) => { if (!t.room) return; const { [t.kind as RoomKey]: _d, ...rest } = f.rooms[t.room] ?? {}; setF({ ...f, rooms: { ...f.rooms, [t.room]: rest } }); };

  const sw = (k: TargetKind, s: Swatch, cur: string, onPick: (id: string) => void) => (
    <button key={s.id} title={s.name} aria-label={s.name} onClick={() => onPick(s.id)}
      className={`h-9 w-9 border transition-all ${cur === s.id ? "outline outline-2 outline-offset-2 outline-bronze border-transparent" : "border-hairline hover:border-charcoal"}`} style={{ background: colour(k, s) }} />
  );
  const picker = (k: TargetKind, cur: string, onPick: (id: string) => void) => (
    k === "wall" || k === "facade" ? (
      <>
        {WALL_FAMILIES.map((fam) => (
          <div key={fam} className="mb-2.5">
            <p className="text-[9px] uppercase tracking-technical text-charcoal/40 mb-1.5">{fam}</p>
            <div className="flex flex-wrap gap-2">{WALL_FINISHES.filter((s) => s.tex === fam).map((s) => sw(k, s, cur, onPick))}</div>
          </div>
        ))}
        <label className="mt-3 flex items-center gap-3 border-t border-hairline pt-3 cursor-pointer">
          <input type="color" value={cur.startsWith("custom:") ? cur.slice(7) : "#D8CCB8"} onChange={(e) => onPick("custom:" + e.target.value)} className="h-9 w-9 p-0 border border-hairline bg-transparent cursor-pointer" />
          <span className="text-[11px] uppercase tracking-technical text-charcoal/60">Custom colour</span>
        </label>
      </>
    ) : <div className="flex flex-wrap gap-2">{LISTS[k].map((s) => sw(k, s, cur, onPick))}</div>
  );
  const name = (k: TargetKind, id: string) => (id === "estate" ? "Estate Original" : pick(LISTS[k], id).name);

  const roomIds = res.rooms.map((r) => r.id).filter((id) => Object.keys(f.rooms[id] ?? {}).length || SIDES.some((sd) => f.walls[`${id}:${sd}`]));
  const overrides = roomIds.map((id) => [id, f.rooms[id] ?? {}] as [string, Partial<Record<RoomKey, string>>]);
  const tabBtn = (k: "finishes" | "spec", l: string) => <button onClick={() => setTab(k)} className={`spec flex-1 py-2.5 border-b transition-colors ${tab === k ? "border-bronze text-bronze" : "border-hairline text-charcoal/55 hover:text-charcoal"}`}>{l}</button>;

  return (
    <>
      <button onClick={onToggle} aria-label="Toggle finishes" style={{ right: open ? 316 : 20 }} className={`spec absolute top-[84px] z-10 bg-alabaster/92 backdrop-blur border border-hairline px-3 py-2 hover:text-bronze transition-[right,color] duration-500 sm:right-5 ${open ? "max-sm:hidden" : ""}`}>
        {open ? "Close ✕" : <><span className="hidden sm:inline">Customize </span>Finishes</>}
      </button>
      <aside className={`absolute top-[76px] right-0 bottom-[88px] w-[300px] max-w-[88vw] bg-alabaster/92 backdrop-blur-md border-l border-y border-hairline transition-transform duration-500 flex flex-col ${open ? "translate-x-0" : "translate-x-full"}`}>
        <div className="p-5 pb-0 relative"><button onClick={onToggle} className="sm:hidden spec absolute top-4 right-4 px-2 py-1 border border-hairline">Close ✕</button><p className="spec text-bronze">Atelier Mode</p><h3 className="title text-2xl mb-3">Customize Finishes</h3><div className="flex">{tabBtn("finishes", "Finishes")}{tabBtn("spec", "Specification")}</div></div>
        <div className="flex-1 overflow-y-auto p-5">
          {tab === "finishes" ? (
            <>
              {selection ? (
                <section className="mb-6 border border-bronze/60 p-3">
                  <div className="flex justify-between items-start gap-2 mb-2">
                    <div><p className="text-[9px] uppercase tracking-technical text-bronze">Selected</p><p className="title text-xl leading-tight">{targetLabel(res, selection)}</p></div>
                    <button onClick={clearSelection} className="spec text-charcoal/50 hover:text-charcoal" aria-label="Clear selection">✕</button>
                  </div>
                  {selection.room && ROOM_KINDS.includes(selection.kind) && (() => {
                    const opts: Scope[] = selection.kind === "wall" ? ["wall", "room", "house"] : ["room", "house"];
                    const L: Record<Scope, string> = { wall: "This wall", room: "This room", house: "Whole house" };
                    const roomName = res.rooms.find((r) => r.id === selection.room)?.name;
                    const what = selection.kind === "wall" ? "walls" : selection.kind === "floor" ? "flooring" : "cabinetry";
                    const msg = scope === "wall" ? `Paints only the ${SIDE_NAME[selection.side!]} wall of ${roomName}.` : scope === "room" ? `Applies to all ${what} in ${roomName}.` : `Applies to every room's ${what}.`;
                    return (<>
                      <div className="flex mb-2 border border-hairline">{opts.map((o) => <button key={o} onClick={() => setScope(o)} className={`spec flex-1 py-1.5 px-1 whitespace-nowrap text-[9px] transition-colors ${scope === o ? "bg-charcoal text-alabaster" : "hover:text-bronze"}`}>{L[o]}</button>)}</div>
                      <p className="text-[11px] text-charcoal/60 mb-3 font-serif italic">{msg}</p>
                    </>);
                  })()}
                  {picker(selection.kind, valueOf(selection.kind, selection.room, selection.side), (id) => applyTarget(selection, id))}
                  {selection.kind === "wall" && selection.room && (
                    <div className="mt-3 flex flex-col gap-1.5 items-start">
                      {f.walls[`${selection.room}:${selection.side}`] && <button onClick={() => resetWall(selection)} className="spec text-charcoal/60 hover:text-bronze underline underline-offset-4">Reset this wall</button>}
                      {SIDES.some((sd) => f.walls[`${selection.room}:${sd}`]) && <button onClick={() => resetRoomWalls(selection.room!)} className="spec text-charcoal/60 hover:text-bronze underline underline-offset-4">Reset all walls in this room</button>}
                    </div>
                  )}
                  {selection.room && selection.kind !== "wall" && ROOM_KINDS.includes(selection.kind) && f.rooms[selection.room]?.[selection.kind as RoomKey] && (
                    <button onClick={() => resetRoom(selection)} className="spec mt-3 text-charcoal/60 hover:text-bronze underline underline-offset-4">Reset to whole-house finish</button>
                  )}
                </section>
              ) : (
                <p className="text-[11px] leading-relaxed text-charcoal/60 border-l border-bronze pl-3 mb-6">Click any wall, floor, cabinet, the roof or the exterior in the 3D view to customise that surface on its own.</p>
              )}
              {selection && <button onClick={() => setShowAll((v) => !v)} className="spec w-full flex justify-between border-y border-hairline py-2.5 mb-4 hover:text-bronze"><span>Whole house finishes</span><span>{showAll ? "−" : "+"}</span></button>}
              {!selection && <p className="spec text-charcoal/50 mb-4">Whole house</p>}
              {(!selection || showAll) && GLOBAL.map((k) => (
                <section key={k} className="mb-6">
                  <div className="flex justify-between items-baseline mb-2"><h4 className="spec">{TITLES[k]}</h4><span className="text-[11px] text-charcoal/55 font-serif italic">{name(k, valueOf(k))}</span></div>
                  {picker(k, valueOf(k), (id) => applyGlobal(k, id))}
                </section>
              ))}
              <p className="text-[11px] leading-relaxed text-charcoal/50 border-t border-hairline pt-4">Picking a whole-house finish replaces any per-room and per-wall choices for that material.</p>
            </>
          ) : (
            <div>
              <p className="spec text-charcoal/50 mb-3">Whole house</p>
              <dl className="border-y border-hairline divide-y divide-[rgba(26,26,26,0.12)] mb-6">
                {GLOBAL.map((k) => { const id = valueOf(k); const s = pick(LISTS[k], id); return (
                  <div key={k} className="py-2.5 flex items-center gap-3"><span className="h-5 w-5 border border-hairline shrink-0" style={{ background: colour(k, s) }} /><div className="min-w-0"><dt className="text-[9px] uppercase tracking-technical text-charcoal/45">{TITLES[k]}</dt><dd className="text-sm">{name(k, id)}</dd></div></div>
                ); })}
              </dl>
              <p className="spec text-charcoal/50 mb-3">Room &amp; wall overrides</p>
              {overrides.length === 0 ? <p className="text-[11px] text-charcoal/50">None yet — click a surface in the 3D view.</p> : (
                <div className="space-y-3">
                  {overrides.map(([id, o]) => (
                    <div key={id} className="border border-hairline p-3">
                      <p className="title text-lg leading-tight mb-1.5">{res.rooms.find((r) => r.id === id)?.name}</p>
                      {(Object.entries(o) as [RoomKey, string][]).map(([k, v]) => { const s = pick(LISTS[k], v); return (
                        <div key={k} className="flex items-center gap-2 py-0.5"><span className="h-4 w-4 border border-hairline" style={{ background: s.color }} /><span className="text-[11px] text-charcoal/60 w-16">{TITLES[k].split(" ")[0]}</span><span className="text-xs">{s.name}</span></div>
                      ); })}
                      {SIDES.filter((sd) => f.walls[`${id}:${sd}`]).map((sd) => { const s = pick(WALL_FINISHES, f.walls[`${id}:${sd}`]); return (
                        <div key={sd} className="flex items-center gap-2 py-0.5"><span className="h-4 w-4 border border-hairline" style={{ background: s.color }} /><span className="text-[11px] text-charcoal/60 w-16">{SIDE_NAME[sd]}</span><span className="text-xs">{s.name}</span></div>
                      ); })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
