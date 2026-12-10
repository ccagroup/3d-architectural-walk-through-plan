import type { Residence } from "./schema";

/** Finishes catalogue. Add a swatch here and it appears in the "Customize Finishes" drawer automatically. */
export interface Swatch { id: string; name: string; color: string; rough?: number; bump?: number; tex?: string; metal?: number }

export const WALL_FINISHES: Swatch[] = [
  // Neutrals
  { id: "chalk-limewash", name: "Chalk Limewash", color: "#EFEBE3", rough: 0.95, bump: 0.35, tex: "Neutrals" },
  { id: "gallery-white", name: "Gallery White", color: "#F6F4F0", rough: 0.9, bump: 0.2, tex: "Neutrals" },
  { id: "warm-greige", name: "Warm Greige", color: "#CFC6B8", rough: 0.92, bump: 0.35, tex: "Neutrals" },
  { id: "travertine-stone", name: "Travertine", color: "#DDD2BE", rough: 0.9, bump: 0.5, tex: "Neutrals" },
  { id: "dove-grey", name: "Dove Grey", color: "#BDBDBA", rough: 0.9, bump: 0.25, tex: "Neutrals" },
  { id: "charcoal-clay", name: "Charcoal Clay", color: "#55575A", rough: 0.9, bump: 0.3, tex: "Neutrals" },
  // Warm
  { id: "cream-plaster", name: "Cream Plaster", color: "#E8DCBE", rough: 0.9, bump: 0.3, tex: "Warm" },
  { id: "butter-yellow", name: "Butter Yellow", color: "#E3CF8A", rough: 0.85, bump: 0.2, tex: "Warm" },
  { id: "saffron", name: "Saffron Ochre", color: "#D9A441", rough: 0.85, bump: 0.25, tex: "Warm" },
  { id: "blush-clay", name: "Blush Clay", color: "#E2BFAE", rough: 0.9, bump: 0.3, tex: "Warm" },
  { id: "terracotta-wash", name: "Terracotta Wash", color: "#C47A56", rough: 0.9, bump: 0.35, tex: "Warm" },
  { id: "venetian-plaster", name: "Venetian Plaster", color: "#D8CCB8", rough: 0.42, bump: 0.9, tex: "Warm" },
  { id: "brushed-bronze", name: "Bronze Plaster", color: "#A88B67", rough: 0.5, bump: 0.7, tex: "Warm" },
  // Greens
  { id: "sage-matte", name: "Sage Matte", color: "#AEB8A3", rough: 0.9, bump: 0.25, tex: "Greens" },
  { id: "eucalyptus", name: "Eucalyptus", color: "#8FA596", rough: 0.9, bump: 0.25, tex: "Greens" },
  { id: "olive-grove", name: "Olive Grove", color: "#8B8A55", rough: 0.9, bump: 0.25, tex: "Greens" },
  { id: "forest-deep", name: "Deep Forest", color: "#3F5846", rough: 0.9, bump: 0.25, tex: "Greens" },
  // Blues
  { id: "mist-blue", name: "Mist Blue", color: "#B8CBD6", rough: 0.9, bump: 0.2, tex: "Blues" },
  { id: "harbour-blue", name: "Harbour Blue", color: "#7FA3C0", rough: 0.85, bump: 0.2, tex: "Blues" },
  { id: "teal-lagoon", name: "Teal Lagoon", color: "#3E8A8C", rough: 0.85, bump: 0.2, tex: "Blues" },
  { id: "midnight-navy", name: "Midnight Navy", color: "#2C3E5B", rough: 0.85, bump: 0.2, tex: "Blues" },
  // Bold
  { id: "lilac-haze", name: "Lilac Haze", color: "#C7B8D6", rough: 0.9, bump: 0.2, tex: "Bold" },
  { id: "rose-dust", name: "Dusty Rose", color: "#C98F9A", rough: 0.9, bump: 0.2, tex: "Bold" },
  { id: "burgundy", name: "Burgundy", color: "#7A2E3A", rough: 0.85, bump: 0.2, tex: "Bold" },
  { id: "aubergine", name: "Aubergine", color: "#4A2F4F", rough: 0.85, bump: 0.2, tex: "Bold" },
];
/** Wall swatches reuse `tex` as the colour-family label shown in the drawer. */
export const WALL_FAMILIES = ["Neutrals", "Warm", "Greens", "Blues", "Bold"];

export const FLOOR_FINISHES: Swatch[] = [
  { id: "european-oak", name: "Wide-Plank European Oak", color: "#C9A47A", tex: "oak", rough: 0.55 },
  { id: "honed-travertine", name: "Honed Travertine", color: "#D9CDB8", tex: "travertine", rough: 0.5 },
  { id: "polished-microcement", name: "Polished Microcement", color: "#B9B7B2", tex: "microcement", rough: 0.35 },
  { id: "sand-microcement", name: "Sand Microcement", color: "#CDBFA8", tex: "microcement", rough: 0.3 },
  { id: "grey-plank", name: "Smoked Grey Plank", color: "#9B9EA2", tex: "greywood", rough: 0.55 },
  { id: "honed-marble", name: "Honed Marble", color: "#EFEFED", tex: "marble", rough: 0.16 },
  { id: "midnight-marble", name: "Midnight Veined Marble", color: "#1B2745", tex: "marble", rough: 0.14 },
  { id: "golden-marble", name: "Golden Onyx Marble", color: "#E3B84F", tex: "marble", rough: 0.16 },
  { id: "blue-tile", name: "Pale Blue Porcelain", color: "#CBD8E8", tex: "marble", rough: 0.25 },
];
export const CABINET_FINISHES: Swatch[] = [
  { id: "matte-white-lacquer", name: "Matte White Lacquer", color: "#ECEAE4", rough: 0.6 },
  { id: "smoked-walnut", name: "Smoked Walnut", color: "#5A4232", tex: "walnut", rough: 0.5 },
  { id: "lilac-lacquer", name: "Matte Lilac Lacquer", color: "#C9B8D3", rough: 0.6 },
  { id: "sage-lacquer", name: "Matte Sage Lacquer", color: "#9AA690", rough: 0.6 },
  { id: "terracotta-timber", name: "Terracotta Timber", color: "#A85A36", tex: "walnut", rough: 0.5 },
];
export const ROOF_FINISHES: Swatch[] = [
  { id: "estate", name: "Estate Original", color: "#808080" },
  { id: "charcoal-metal", name: "Charcoal Standing Seam", color: "#4A4D52" },
  { id: "terracotta-tile", name: "Terracotta Tile", color: "#A4553A" },
  { id: "bronze-metal", name: "Brushed Bronze", color: "#7A5C3E" },
  { id: "sand-concrete", name: "Sand Concrete", color: "#D8D0BE" },
];
export const TRIM_FINISHES: Swatch[] = [
  { id: "estate", name: "Estate Original", color: "#808080" },
  { id: "white", name: "Gallery White", color: "#F4F2EE" },
  { id: "bronze", name: "Brushed Bronze", color: "#9A7B56" },
  { id: "charcoal", name: "Charcoal", color: "#2B2B2D" },
];

export type RoomKey = "wall" | "floor" | "cabinet";
export interface Finishes {
  wall: string; floor: string; cabinet: string; roof: string; trim: string; facade: string;
  /** Per-room overrides set by clicking a surface. Missing key = use the whole-house value. */
  rooms: Record<string, Partial<Record<RoomKey, string>>>;
  /** Per-wall paint, keyed "roomId:N|S|E|W". Beats the room-level and whole-house values. */
  walls: Record<string, string>;
}
export const defaultFinishes = (r: Residence): Finishes => ({ ...r.defaults, roof: "estate", trim: "estate", facade: "estate", rooms: structuredClone(r.roomDefaults ?? {}), walls: {} });
export const wallFinish = (f: Finishes, room: string, side: string) => f.walls[`${room}:${side}`] ?? f.rooms[room]?.wall ?? f.wall;
export const roomFinish = (f: Finishes, room: string, key: RoomKey) => f.rooms[room]?.[key] ?? f[key];
/** Supports free colours: an id like "custom:#3A7BD5" resolves to a swatch with that colour. */
export const pick = (list: Swatch[], id: string): Swatch =>
  id.startsWith("custom:") ? { id, name: `Custom ${id.slice(7).toUpperCase()}`, color: id.slice(7), rough: 0.88, bump: 0.3 } : list.find((s) => s.id === id) ?? list[0];
export const roofColor = (r: Residence, f: Finishes) => (f.roof === "estate" ? r.roof.color : pick(ROOF_FINISHES, f.roof).color);
export const trimColor = (r: Residence, f: Finishes) => (f.trim === "estate" ? r.exterior.trim : pick(TRIM_FINISHES, f.trim).color);

export const facadeColor = (r: Residence, f: Finishes) => (f.facade === "estate" ? r.exterior.wall : pick(WALL_FINISHES, f.facade).color);
