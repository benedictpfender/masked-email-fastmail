/** Letter-tile colours (R38): each gives at least 5:1 contrast with the white letter. */
export const TILE_PALETTE: readonly string[] = [
  '#4338CA',
  '#0E7490',
  '#0F766E',
  '#15803D',
  '#B45309',
  '#BE185D',
  '#A21CAF',
  '#6D28D9',
];

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** 32-bit FNV-1a over the UTF-16 code units of `text`. */
function fnv1a(text: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), FNV_PRIME) >>> 0;
  }
  return hash;
}

/** The tile colour for a site key (from siteKey); null for no site (the grey "@" tile). */
export function tileColour(key: string | null): string | null {
  if (key === null) return null;
  return TILE_PALETTE[fnv1a(key) % TILE_PALETTE.length] ?? null;
}
