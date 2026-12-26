/** Lowercases and strips accents so "pokemon" also finds "Pokémon". */
export function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
}
