"use client";

import { useCallback, useState } from "react";
import { useLoadedImage } from "@/hooks/useLoadedImage";
import type { LoadedImage } from "@/lib/images";
import { renderMask, type Placement } from "@/lib/placement";
import { fillAreas } from "@/lib/server";
import type { FillPoint } from "@/lib/fills";

/** Runs /fill and keeps the latest filled cake. */
export function useFill() {
  const [result, setResult] = useLoadedImage();
  const [filling, setFilling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (
      base: LoadedImage,
      cake: LoadedImage,
      outline: LoadedImage | null,
      placement: Placement,
      fills: FillPoint[],
      width: number,
    ) => {
      setFilling(true);
      setError(null);
      try {
        // the mask is drawn at the photo's size; the backend rescales it to the base image
        const mask = outline
          ? await renderMask(cake.img, outline.img, placement)
          : null;
        const points = fills.map(({ x, y, color, texture }) => ({
          x,
          y,
          color,
          texture,
        }));
        await setResult(await fillAreas(base.blob, mask, points, width));
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      } finally {
        setFilling(false);
      }
    },
    [setResult],
  );

  const clear = useCallback(() => {
    setResult(null);
  }, [setResult]);

  return { result, filling, error, run, clear };
}
