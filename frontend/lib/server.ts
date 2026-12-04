const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL!;

export type OutlineMode = "auto" | "edges" | "lineart";

export type EdgeParams = {
  mode: OutlineMode;
  detail: number; // 0..1
  smoothing: number;
  minLength: number;
};

export type TraceMethod = "transfer" | "mixed" | "transfer+mixed";

export type TraceParams = {
  method: TraceMethod;
  patchSize: number;
  overlap: number;
  tol: number;
  alpha: number;
  depth: number;
  width: number; // toothpick groove width, px at the backend's working resolution
};

async function postImage(path: string, form: FormData): Promise<Response> {
  const res = await fetch(`${SERVER_URL}${path}`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    let message = `${path} failed: ${res.status}`;
    try {
      const body = await res.json();
      if (body.detail)
        message =
          typeof body.detail === "string"
            ? body.detail
            : JSON.stringify(body.detail);
    } catch {}
    throw new Error(message);
  }
  return res;
}

/**
 * Reference image -> outline PNG (black centerlines on transparent, cropped to the lines),
 * plus which mode actually ran ("auto" resolves to "edges" or "lineart").
 */
export async function extractOutline(
  image: Blob,
  params: EdgeParams,
): Promise<{ blob: Blob; mode: Exclude<OutlineMode, "auto"> }> {
  const form = new FormData();
  form.append("image", image);
  form.append("mode", params.mode);
  form.append("detail", String(params.detail));
  form.append("smoothing", String(params.smoothing));
  form.append("min_length", String(params.minLength));
  const res = await postImage("/edges", form);
  const mode =
    res.headers.get("X-Outline-Mode") === "lineart" ? "lineart" : "edges";
  return { blob: await res.blob(), mode };
}

/** Cake photo + outline mask (same aspect ratio, alpha = outline) -> traced cake PNG. */
export async function traceOutline(
  cake: Blob,
  mask: Blob,
  params: TraceParams,
): Promise<Blob> {
  const form = new FormData();
  form.append("cake", cake);
  form.append("mask", mask, "mask.png");
  form.append("method", params.method);
  form.append("patch_size", String(params.patchSize));
  form.append("overlap", String(params.overlap));
  form.append("tol", String(params.tol));
  form.append("alpha", String(params.alpha));
  form.append("depth", String(params.depth));
  form.append("width", String(params.width));
  return (await postImage("/trace", form)).blob();
}

export type FrostingTexture =
  "smooth" | "buttercream" | "swirl" | "ruffle" | "rustic";

export type FrostingParams = {
  color: string; // #rrggbb
  texture: FrostingTexture;
  blend: "alpha" | "mixed";
  depth: number; // texture relief, 0..3
  scale: number; // texture feature size, 0.3..3
  seed: number; // picks which real frosted-cake photo is used
};

/** Plain top-down cake photo -> frosted cake PNG. */
export async function frostCake(
  cake: Blob,
  params: FrostingParams,
): Promise<Blob> {
  const form = new FormData();
  form.append("cake", cake);
  form.append("color", params.color);
  form.append("texture", params.texture);
  form.append("blend", params.blend);
  form.append("depth", String(params.depth));
  form.append("scale", String(params.scale));
  form.append("seed", String(params.seed));
  return (await postImage("/frost", form)).blob();
}
