/**
 * RESIDENCE SCHEMA — the only contract the UI, 3D generator, 2D plan, elevations
 * and PDF dossier rely on. Add a house = add one object to `residences.ts`.
 *
 * COORDINATES (all metres)
 *   Plan origin = north-west corner of the footprint. +x = east, +y = south.
 *   The street / front facade is ALWAYS the south edge (y = footprint.d).
 *   In 3D: plan x -> world X, plan y -> world Z, height -> world Y (up).
 */
export type Vec3 = [number, number, number];

export type RoomKind =
  | "living" | "dining" | "kitchen" | "store" | "bedroom" | "master"
  | "bath" | "ensuite" | "hall";

export interface Room {
  id: string;
  name: string;
  kind: RoomKind;
  x: number; y: number; w: number; d: number;   // rectangle in plan
  ceiling?: number;                             // default 2.9
  /** Ids of neighbouring rooms this room is fully open to (open-plan): the shared edge gets no wall. */
  openTo?: string[];
}

export type OpeningKind = "door" | "entry" | "window" | "arch";
export interface Opening {
  id: string;
  kind: OpeningKind;
  x: number; y: number;          // centre point ON the wall line
  axis: "h" | "v";               // h = wall runs east-west, v = wall runs north-south
  width: number;
  height?: number;               // default by kind
  sill?: number;                 // windows only, default 0.95
  swing?: "in" | "out";          // doors, for the 2D swing arc
}

export type FixtureKind = "kitchen-run" | "wall-cabinets" | "wardrobe" | "tv-unit" | "vanity" | "shelving";
export interface Fixture {
  id: string; kind: FixtureKind; room: string;
  x: number; y: number; w: number; d: number; h: number;
  /** Kitchen worktops: fit a sink or a hob into the stone top. */
  detail?: "sink" | "hob";
}

/** A hand-placed piece of loose furniture. If a room has any, automatic placement is skipped for that room. */
export interface Decor {
  room: string;
  type: "sofa" | "armchair" | "coffee" | "rug" | "plant" | "sidetable" | "floorlamp" | "ottoman" | "island" | "fridge" | "console" | "diningSet";
  x: number; z: number;               // plan metres (z = plan y)
  face?: "N" | "S" | "E" | "W";       // direction the piece faces (default S)
  w?: number; d?: number;             // override default footprint
}

export interface Porch {
  x: number; y: number; w: number; d: number;   // slab projecting beyond footprint
  steps: number;
  columnStyle?: "round" | "steel";
  columns: [number, number][];                  // plan positions; empty = none
  canopy: boolean;
}

export interface Roof {
  type: "hip" | "gable" | "flat";
  pitchDeg?: number;             // hip / gable
  ridgeAxis?: "x" | "y";         // gable ridge direction
  overhang: number;
  parapet?: number;              // flat roofs: parapet height
  terrace?: boolean;             // flat roofs: railing + roof terrace
  pergola?: boolean;             // flat roofs: steel pergola over the terrace
  frontGable?: { x: number; w: number }; // hip roofs: gabled projection over the entrance (plan x-range)
  /** Irregular plans: one hip per wing instead of a single hip over the whole footprint (plan rectangles, metres). */
  wings?: { x: number; y: number; w: number; d: number }[];
  material: string;              // label for HUD / spec sheet
  color: string;                 // hex used by 3D + elevations
}

export interface TourStop {
  room: string;                  // room id the camera walks into
  pill?: string;                 // label for the bottom room bar (omit = no pill)
  callout?: { title: string; detail: string };
  look?: [number, number];       // optional plan point (x,z) the camera faces at this stop
  /** Where the camera stands in the room (plan metres). Defaults to just inside the door. */
  at?: [number, number];
  /** Plan points the camera walks through, in order, after entering the room and before reaching `at`. */
  via?: [number, number][];
}

export interface Residence {
  id: string;                    // unique, used in URLs
  number: string;                // "01"
  title: string;                 // "The Hip-Roof Pavilion"
  style: string;
  orientation: string;           // "South-facing"
  footprint: { w: number; d: number };
  lot: { w: number; d: number };
  rooms: Room[];
  openings: Opening[];
  fixtures: Fixture[];
  decor?: Decor[];
  porch: Porch;
  roof: Roof;
  exterior: { wall: string; plinth: string; trim: string; windowFrame: string; doorColor: string; paving: string; accent?: string; interiorDoor?: string; windowGrille?: boolean };
  defaults: { wall: string; floor: string; cabinet: string };   // ids from materials catalogue (Step 5)
  /** Optional per-room starting finishes, e.g. { bed1: { floor: "golden-marble" } }. */
  roomDefaults?: Record<string, { wall?: string; floor?: string; cabinet?: string }>;
  /** The walkthrough is GENERATED from rooms + doors: list rooms in the order to visit. */
  tour: {
    intro: { title: string; detail: string };   // facade callout
    porch: { title: string; detail: string };   // entrance callout
    stops: TourStop[];
  };
}

/* ---- derived helpers (never stored, always computed) ---- */
export const SQFT_PER_SQM = 10.7639;
export const areaSqm = (r: Residence) => Math.round(r.footprint.w * r.footprint.d);
export const areaSqFt = (r: Residence) => Math.round(areaSqm(r) * SQFT_PER_SQM);
export const bedroomCount = (r: Residence) =>
  r.rooms.filter((x) => x.kind === "bedroom" || x.kind === "master").length;
