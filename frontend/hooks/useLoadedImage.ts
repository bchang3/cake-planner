"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadImage, revoke, type LoadedImage } from "@/lib/images";

/** Holds one decoded image, revoking the previous object URL whenever it's replaced or unmounted. */
export function useLoadedImage() {
  const [image, setImage] = useState<LoadedImage | null>(null);
  const current = useRef<LoadedImage | null>(null);

  const set = useCallback(async (blob: Blob | null) => {
    const next = blob ? await loadImage(blob) : null;
    revoke(current.current);
    current.current = next;
    setImage(next);
    return next;
  }, []);

  useEffect(() => () => revoke(current.current), []);

  return [image, set] as const;
}
