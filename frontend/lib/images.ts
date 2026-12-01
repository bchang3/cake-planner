export type LoadedImage = { blob: Blob; url: string; img: HTMLImageElement };

/** Decode a blob into an <img> backed by an object URL (caller revokes `url` when done). */
export async function loadImage(blob: Blob): Promise<LoadedImage> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("could not read image");
  }
  return { blob, url, img };
}

export function revoke(image: LoadedImage | null | undefined) {
  if (image) URL.revokeObjectURL(image.url);
}
