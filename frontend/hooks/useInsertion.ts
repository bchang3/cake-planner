"use client";

import { useCallback, useState } from "react";
import { useLoadedImage } from "@/hooks/useLoadedImage";
import type { LoadedImage } from "@/lib/images";
import { insertObjects, type LightParams } from "@/lib/server";
import type { Topper } from "@/lib/toppers";

/** Runs /insert and keeps the latest render plus the light direction it used. */
export function useInsertion() {
  const [result, setResult] = useLoadedImage();
  const [inserting, setInserting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [light, setLight] = useState<{
    azimuth: number;
    elevation: number;
  } | null>(null);

  const run = useCallback(
    async (
      base: LoadedImage,
      plain: Blob | null,
      toppers: Topper[],
      params: LightParams,
      mesh: File | null,
    ) => {
      setInserting(true);
      setError(null);
      try {
        const objects = toppers.map(
          ({ kind, cx, cy, size, rotation, color }) => ({
            kind,
            cx,
            cy,
            size,
            rotation,
            color,
          }),
        );
        const out = await insertObjects(
          base.blob,
          objects,
          params,
          plain,
          mesh,
        );
        await setResult(out.blob);
        setLight({ azimuth: out.azimuth, elevation: out.elevation });
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      } finally {
        setInserting(false);
      }
    },
    [setResult],
  );

  const clear = useCallback(() => {
    setResult(null);
  }, [setResult]);

  return { result, inserting, error, light, run, clear };
}
