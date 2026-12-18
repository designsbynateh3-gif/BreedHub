"use client";
import BreedsDirectory from "@/components/BreedsDirectory";

/**
 * Breed Directory inside the app shell. It renders the SAME component as the
 * public `/breeds` page, so the signed-in experience can never drift from the
 * signed-out one.
 */
export default function BreedsSection() {
  return <BreedsDirectory heading="Breed directory" />;
}
