import type { FrostingTexture } from "@/lib/server";

/** A click inside the outline: the area around it gets frosted in `color` / `texture`. */
export type FillPoint = {
  id: number;
  x: number; // fraction of cake width
  y: number; // fraction of cake height
  color: string; // #rrggbb
  texture: FrostingTexture;
};

const MARKER = 9; // px at canvas resolution

/** Topmost fill marker under canvas point (x, y), or null. */
export function hitFill(
  fills: FillPoint[],
  x: number,
  y: number,
  w: number,
  h: number,
) {
  for (let i = fills.length - 1; i >= 0; i--) {
    const f = fills[i];
    if (Math.hypot(x - f.x * w, y - f.y * h) <= MARKER + 3) return f;
  }
  return null;
}

/** Fill markers: a dot of the fill colour with its number; the selected one ringed. */
export function drawFills(
  ctx: CanvasRenderingContext2D,
  fills: FillPoint[],
  selectedId: number | null,
  w: number,
  h: number,
) {
  ctx.save();
  ctx.font = "bold 10px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  fills.forEach((f, i) => {
    const x = f.x * w;
    const y = f.y * h;
    ctx.beginPath();
    ctx.arc(x, y, MARKER, 0, 2 * Math.PI);
    ctx.fillStyle = f.color;
    ctx.fill();
    ctx.lineWidth = f.id === selectedId ? 3 : 1.5;
    ctx.strokeStyle = f.id === selectedId ? "#4e3894" : "rgba(20,16,40,0.6)";
    ctx.stroke();
    ctx.fillStyle = "rgba(20,16,40,0.85)";
    ctx.fillText(String(i + 1), x, y + 0.5);
  });
  ctx.restore();
}
