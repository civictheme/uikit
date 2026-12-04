/**
 * Colour string helpers. Pure; used on getComputedStyle output and on
 * user-typed values.
 */
const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX3 = /^#[0-9a-f]{3}$/i;
const RGB = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i;
const SRGB = /^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i;

const byteHex = (value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
const alphaOf = (raw) => {
  if (raw === undefined) return 1;
  return raw.endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw);
};

/**
 * A computed CSS colour as `{ hex, alpha }`, or null when it is not an sRGB
 * colour this app can express as a token value.
 */
export function parseCssColour(input) {
  if (typeof input !== 'string') return null;
  const value = input.trim().toLowerCase();
  if (value === 'transparent') return { hex: '#000000', alpha: 0 };
  if (HEX6.test(value)) return { hex: value, alpha: 1 };
  if (HEX3.test(value)) return { hex: `#${[...value.slice(1)].map((digit) => digit + digit).join('')}`, alpha: 1 };
  const rgb = RGB.exec(value);
  if (rgb) return { hex: `#${byteHex(+rgb[1])}${byteHex(+rgb[2])}${byteHex(+rgb[3])}`, alpha: alphaOf(rgb[4]) };
  const srgb = SRGB.exec(value);
  if (srgb) return { hex: `#${byteHex(srgb[1] * 255)}${byteHex(srgb[2] * 255)}${byteHex(srgb[3] * 255)}`, alpha: alphaOf(srgb[4]) };
  return null;
}

/** A typed value as a recipe literal ("#rrggbb", "transparent") or null. */
export function toLiteral(input) {
  const parsed = parseCssColour(input?.startsWith?.('#') || input === 'transparent' ? input : `#${input}`);
  if (!parsed) return null;
  return parsed.alpha === 0 ? 'transparent' : parsed.hex;
}

/** A parsed colour as the resolved maps spell it; null if semi-transparent. */
export function resolvedKey(parsed) {
  if (!parsed) return null;
  if (parsed.alpha === 0) return 'transparent';
  return parsed.alpha === 1 ? parsed.hex : null;
}
