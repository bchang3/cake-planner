import type { FrostingTexture } from "@/lib/server";

export const FROSTING_COLORS: { name: string; hex: string }[] = [
  { name: "Vanilla", hex: "#fff1c9" },
  { name: "White", hex: "#fbfaf7" },
  { name: "Strawberry", hex: "#f6c1d0" },
  { name: "Chocolate", hex: "#6b3e26" },
  { name: "Mint", hex: "#bfe3c0" },
  { name: "Lemon", hex: "#fbe77a" },
  { name: "Blueberry", hex: "#9fb4e8" },
  { name: "Lavender", hex: "#cdb6e6" },
];

export const FROSTING_TEXTURES: {
  value: FrostingTexture;
  label: string;
  info: string;
  /** real cake-top photos the backend has for this texture (backend/cake_tops/tops.json) */
  sources: number;
}[] = [
  { value: "buttercream", label: "Buttercream", info: "Spatula strokes.", sources: 3 },
  { value: "swirl", label: "Swirl", info: "Piped rosette swirls all over.", sources: 3 },
  { value: "smooth", label: "Smooth", info: "Scraper-smooth, almost flat.", sources: 2 },
];

export const textureMeta = (t: FrostingTexture) =>
  FROSTING_TEXTURES.find((x) => x.value === t)!;
