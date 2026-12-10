/** What the client can click in the 3D view. `room` is set for wall / floor / cabinet targets; `side` for walls. */
export type TargetKind = "wall" | "floor" | "cabinet" | "roof" | "trim" | "facade";
export type Side = "N" | "S" | "E" | "W";
export interface Target { kind: TargetKind; room?: string; side?: Side }
/** How far a choice reaches: one wall, a whole room, or the entire house. */
export type Scope = "wall" | "room" | "house";
/** Props to spread on an R3F element so it becomes clickable / hoverable. */
export type Handlers = (t: Target) => Record<string, unknown>;
export const same = (a?: Target | null, b?: Target | null) => !!a && !!b && a.kind === b.kind && a.room === b.room && a.side === b.side;
export const SIDE_NAME: Record<Side, string> = { N: "North", S: "South", E: "East", W: "West" };
export const SIDES: Side[] = ["N", "S", "E", "W"];
export const defaultScope = (k: TargetKind): Scope => (k === "wall" ? "wall" : "room");
