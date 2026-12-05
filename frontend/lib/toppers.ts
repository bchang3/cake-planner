import type { TopperKind } from "@/lib/server";

/** A 3D object placed on the cake, in units relative to the cake image (like Placement). */
export type Topper = {
  id: number;
  kind: TopperKind;
  cx: number; // centre x, fraction of cake width
  cy: number; // centre y, fraction of cake height
  size: number; // largest dimension (a candle's height), fraction of cake width
  rotation: number; // degrees around the vertical axis
  color: string; // #rrggbb; unused by fruit
};

export const TOPPER_KINDS: {
  value: TopperKind;
  label: string;
  info: string;
  size: number;
  /** null = the object has its own natural colour */
  color: string | null;
  /** footprint radius on the cake as a fraction of `size` (for the placement markers) */
  footprint: number;
}[] = [
  {
    value: "candle",
    label: "Candle",
    info: "Striped birthday candle with a lit flame that glows on the frosting.",
    size: 0.2,
    color: "#5b8def",
    footprint: 0.05,
  },
  {
    value: "rosette",
    label: "Rosette",
    info: "Piped buttercream swirl (star tip).",
    size: 0.1,
    color: "#f6c1d0",
    footprint: 0.5,
  },
  {
    value: "cherry",
    label: "Cherry",
    info: "Glossy cherry with a stem.",
    size: 0.08,
    color: null,
    footprint: 0.33,
  },
  {
    value: "strawberry",
    label: "Strawberry",
    info: "Whole strawberry, tip up, with seeds and leaves.",
    size: 0.09,
    color: null,
    footprint: 0.45,
  },
  {
    value: "pearl",
    label: "Sugar pearl",
    info: "Metallic dragée: a mirror ball that reflects the cake around it.",
    size: 0.035,
    color: "#d8d8e0",
    footprint: 0.5,
  },
  {
    value: "mesh",
    label: "Custom .obj",
    info: "Your own 3D model (upload an .obj below).",
    size: 0.15,
    color: "#e0b040",
    footprint: 0.5,
  },
];

export const topperKind = (k: TopperKind) =>
  TOPPER_KINDS.find((t) => t.value === k)!;

export function newTopper(kind: TopperKind, id: number, count: number): Topper {
  const meta = topperKind(kind);
  // fan new objects out around the centre so they don't stack
  const a = count * 2.4;
  const r = count ? 0.12 : 0;
  return {
    id,
    kind,
    cx: 0.5 + r * Math.cos(a),
    cy: 0.5 + r * Math.sin(a),
    size: meta.size,
    rotation: 0,
    color: meta.color ?? "#ffffff",
  };
}

/** Marker radius in canvas pixels (never too small to grab). */
export function markerRadius(t: Topper, w: number) {
  return Math.max(10, topperKind(t.kind).footprint * t.size * w);
}

/** Topmost topper under canvas point (x, y), or null. */
export function hitTopper(
  toppers: Topper[],
  x: number,
  y: number,
  w: number,
  h: number,
) {
  for (let i = toppers.length - 1; i >= 0; i--) {
    const t = toppers[i];
    if (Math.hypot(x - t.cx * w, y - t.cy * h) <= markerRadius(t, w)) return t;
  }
  return null;
}

/**
 * Draw placement markers: a footprint disc per topper (selected one outlined) with a
 * short stroke showing which way its shadow will fall for light `azimuth` (degrees
 * clockwise from the top of the photo).
 */
export function drawToppers(
  ctx: CanvasRenderingContext2D,
  toppers: Topper[],
  selectedId: number | null,
  azimuth: number,
  w: number,
  h: number,
) {
  const a = (azimuth * Math.PI) / 180;
  // shadow falls away from the light
  const sx = -Math.sin(a);
  const sy = Math.cos(a);
  ctx.save();
  ctx.lineCap = "round";
  for (const t of toppers) {
    const x = t.cx * w;
    const y = t.cy * h;
    const r = markerRadius(t, w);
    const len = r + t.size * w * 0.5;
    ctx.strokeStyle = "rgba(20, 16, 40, 0.35)";
    ctx.lineWidth = Math.max(3, r * 0.6);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + sx * len, y + sy * len);
    ctx.stroke();

    ctx.fillStyle = topperKind(t.kind).color === null ? "#c0263a" : t.color;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = t.id === selectedId ? 3 : 1.5;
    ctx.strokeStyle = t.id === selectedId ? "#4e3894" : "rgba(255,255,255,0.9)";
    ctx.stroke();
  }
  ctx.restore();
}
