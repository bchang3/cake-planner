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
  { value: "smooth", label: "Smooth", info: "Fondant-like, almost flat.", sources: 3 },
  { value: "buttercream", label: "Buttercream", info: "Spatula strokes.", sources: 3 },
  { value: "swirl", label: "Swirl", info: "Spiral from the centre.", sources: 3 },
  { value: "ruffle", label: "Ruffle", info: "Piped rosettes all over.", sources: 2 },
  { value: "rustic", label: "Rustic", info: "Rough, uneven surface.", sources: 2 },
];

export const textureMeta = (t: FrostingTexture) =>
  FROSTING_TEXTURES.find((x) => x.value === t)!;
