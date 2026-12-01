/** Where the outline sits on the cake, in units relative to the cake image so it survives resizing. */
export type Placement = {
  cx: number; // centre x, fraction of cake width
  cy: number; // centre y, fraction of cake height
  width: number; // outline width, fraction of cake width
  rotation: number; // degrees
};

export const DEFAULT_PLACEMENT: Placement = {
  cx: 0.5,
  cy: 0.5,
  width: 0.5,
  rotation: 0,
};

/** Draw `outline` onto a context of size (w, h) at placement `p`. */
export function drawOutline(
  ctx: CanvasRenderingContext2D,
  outline: HTMLImageElement,
  p: Placement,
  w: number,
  h: number,
) {
  const ow = p.width * w;
  const oh = (ow * outline.naturalHeight) / outline.naturalWidth;
  ctx.save();
  ctx.translate(p.cx * w, p.cy * h);
  ctx.rotate((p.rotation * Math.PI) / 180);
  ctx.drawImage(outline, -ow / 2, -oh / 2, ow, oh);
  ctx.restore();
}

/** Rasterize the placed outline at the cake's resolution; the alpha channel is the mask. */
export function renderMask(
  cake: HTMLImageElement,
  outline: HTMLImageElement,
  p: Placement,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = cake.naturalWidth;
  canvas.height = cake.naturalHeight;
  drawOutline(
    canvas.getContext("2d")!,
    outline,
    p,
    canvas.width,
    canvas.height,
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("mask render failed"))),
      "image/png",
    ),
  );
}
