/** Built-in sample images (files in public/samples). */
export type Sample = {
  id: string;
  name: string;
  /** Full-size image (max 1200px). */
  src: string;
  /** Small preview (max 240px). */
  thumb: string;
  /** Where the image came from (URL), for attribution. */
  credit: string;
  /** Who owns it, shown in the picker. Full list: public/samples/CREDITS.md. */
  owner: string;
};

const sample = (
  kind: "cakes" | "references",
  id: string,
  name: string,
  credit: string,
  owner: string,
): Sample => ({
  id,
  name,
  // cakes are photos (JPEG); references are PNG so thin lines don't pick up JPEG artifacts
  src: `/samples/${kind}/${id}.${kind === "cakes" ? "jpg" : "png"}`,
  thumb: `/samples/${kind}/thumbs/${id}.jpg`,
  credit,
  owner,
});

export const CAKE_SAMPLES: Sample[] = [
  sample(
    "cakes",
    "vanilla-in-pan",
    "Vanilla cake in pan",
    "https://thescranline.com/wp-content/uploads/2025/02/VANILLA-CAKE-RECIPE-25-STEP-BY-STEP25-768x1024.jpg",
    "The Scranline",
  ),
  sample(
    "cakes",
    "victoria-sponge",
    "Victoria sponge",
    "https://annabanana.co/wp-content/uploads/2022/05/Best-Victoria-Sponge-Cake-Process-Shots-8.jpg",
    "Anna Banana",
  ),
  sample(
    "cakes",
    "heart-in-pan",
    "Heart-shaped cake",
    "https://www.preciouscore.com/wp-content/uploads/2024/03/Plain-Cake-Recipe.jpg",
    "Precious Core",
  ),
];

export const REFERENCE_SAMPLES: Sample[] = [
  sample(
    "references",
    "psyduck",
    "Psyduck sticker",
    "https://www.pokemoncenter.com/images/DAMRoot/High/10007/P11023_710E13188_02.jpg",
    "Pokémon Center · Psyduck © The Pokémon Company",
  ),
  sample(
    "references",
    "happy-birthday",
    "Happy Birthday lettering",
    "https://www.citypng.com/public/uploads/preview/hd-black-happy-birthday-text-png-704081694609133ehjqkhelwm.png",
    "CityPNG",
  ),
  sample(
    "references",
    "soccer-ball",
    "Flaming soccer ball",
    "https://as1.ftcdn.net/jpg/02/11/16/42/1000_F_211164215_ZWlG1rWSWZl9zvJrsJBxAFxHnlw4GAZf.jpg",
    "Adobe Stock #211164215",
  ),
  sample(
    "references",
    "snoopy-woodstock",
    "Snoopy & Woodstock",
    "https://media.desenio.com/site_images/685d719a9ba509224c94bf6d_1199799390_18198-8.jpg",
    "Desenio · Peanuts © Peanuts Worldwide",
  ),
];

/** Fetch a sample as a File so it goes through the same path as an upload. */
export async function sampleFile(s: Sample): Promise<File> {
  const res = await fetch(s.src);
  if (!res.ok) throw new Error(`could not load sample ${s.name}`);
  const blob = await res.blob();
  return new File([blob], s.src.split("/").pop()!, { type: blob.type });
}
