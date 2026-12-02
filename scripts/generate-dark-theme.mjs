#!/usr/bin/env node
// Writes src/dark-theme.css, the app's night mode, from Tailwind's own palette (node_modules/tailwindcss/theme.css).
// Run it again after a Tailwind upgrade that changes the palette, or after changing a rule below:
//   node scripts/generate-dark-theme.mjs
// test/client/dark-theme.test.ts fails while the committed file differs from what this writes.
//
// The app's components are written with light classes (bg-white, text-slate-900, bg-indigo-50, text-indigo-700, …)
// and none of them know about night mode. While the system is dark, the stylesheet repaints the palette instead:
//
// - Neutral scales (slate, stone, …) turn over: 50 becomes the darkest shade and 950 the lightest, so a light page
//   with dark text becomes a dark page with light text, borders and fills included. Their 600–900 backgrounds, the few
//   dark buttons and notices with white text, become raised grey fills instead, so the white text still reads; their
//   950 backgrounds, the dark ends of the reading tiles' gradients, stay as they are.
// - Pictures are untouched.
// - White, where it is a surface (bg-white, border-white, a gradient's white stop), becomes the dark card colour.
//   White as ink (text-white, on coloured buttons and pictures) stays white.
// - A colour's light shades (50–300), the soft badge and panel fills, their borders and rings, become dark tints of
//   that colour. Its 400–950 backgrounds are unchanged, so a coloured button keeps its white text.
// - Coloured text gets its own scale, through Tailwind's --text-color-* namespace: its dark shades (500–950), written
//   for a white page, become light ones that read on the dark surfaces and tints.
// - A focus ring's offset gap, white by default, is the page colour.
//
// Tailwind looks a background's colour up under --background-color-* before --color-*, a border's under
// --border-color-*, and text under --text-color-*; that lets one shade name hold a different colour for each use.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const THEME_PATH = resolve(ROOT, 'node_modules/tailwindcss/theme.css');
export const OUTPUT_PATH = resolve(ROOT, 'src/dark-theme.css');

export const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
export const NEUTRALS = ['slate', 'gray', 'zinc', 'neutral', 'stone'];
export const ACCENTS = [
  'red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet',
  'purple', 'fuchsia', 'pink', 'rose',
];

/** The dark card colour that bg-white becomes, and that a colour's tints are mixed into. */
export const SURFACE = { l: 0.225, c: 0.032, h: 262 };

/** A neutral's dark shades: each one's lightness, with the chroma and hue of the light shade it stands in for. */
const NEUTRAL_LIGHTNESS = { 50: 0.18, 100: 0.26, 200: 0.305, 300: 0.38, 400: 0.6, 500: 0.7, 600: 0.79, 700: 0.86, 800: 0.905, 900: 0.945, 950: 0.98 };
const NEUTRAL_MIRROR = { 50: 900, 100: 800, 200: 700, 300: 600, 400: 500, 500: 400, 600: 300, 700: 200, 800: 100, 900: 50, 950: 50 };
/** A neutral's 600–900 backgrounds, raised grey fills that hold white text; its 950 stays as it is, for gradients. */
const NEUTRAL_RAISED = { 600: 0.49, 700: 0.45, 800: 0.4, 900: 0.35 };

/** How much of a colour's 500 each light shade's dark tint holds, mixed into the surface. */
const TINT_SHARE = { 50: 0.16, 100: 0.24, 200: 0.34, 300: 0.5 };

/** Coloured text: the light shade (or the mix of two) that each shade's text becomes. */
const TEXT_SHADE = { 50: [50], 100: [100], 200: [200], 300: [500], 400: [400], 500: [400], 600: [300, 400], 700: [300], 800: [200], 900: [100], 950: [50] };

/** @typedef {{ l: number, c: number, h: number }} Oklch An OKLCH colour, lightness from 0 to 1. */

// --- Colour arithmetic: OKLCH as CSS writes it, OKLab for mixing (CSS color-mix's "in oklab"), sRGB for contrast. ---

/**
 * The palette from Tailwind's theme.css: { indigo: { 50: { l, c, h }, … }, … }.
 * @param {string} themeCss
 * @returns {Record<string, Record<string, Oklch>>}
 */
export function readPalette(themeCss) {
  /** @type {Record<string, Record<string, Oklch>>} */
  const palette = {};
  for (const match of themeCss.matchAll(/--color-([a-z]+)-(\d+):\s*oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)/g)) {
    (palette[match[1]] ??= {})[match[2]] = { l: Number(match[3]) / 100, c: Number(match[4]), h: Number(match[5]) };
  }
  return palette;
}

const toLab = ({ l, c, h }) => ({ l, a: c * Math.cos((h * Math.PI) / 180), b: c * Math.sin((h * Math.PI) / 180) });
const fromLab = ({ l, a, b }) => {
  const c = Math.hypot(a, b);
  return { l, c, h: c < 1e-6 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
};

/** color-mix(in oklab, first `share`, second). */
export function mix(first, second, share) {
  const x = toLab(first);
  const y = toLab(second);
  return fromLab({ l: x.l * share + y.l * (1 - share), a: x.a * share + y.a * (1 - share), b: x.b * share + y.b * (1 - share) });
}

/** Linear sRGB channels, clipped to the sRGB gamut. */
export function linearRgb(color) {
  const { l, a, b } = toLab(color);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (value) => Math.min(1, Math.max(0, value));
  return [
    clip(4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1),
    clip(-1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1),
    clip(-0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1),
  ];
}

/** The colour as #rrggbb. */
export function hex(color) {
  const encode = (value) => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
  return `#${linearRgb(color).map(value => Math.round(encode(value) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG contrast ratio between two colours. */
export function contrast(first, second) {
  const luminance = (color) => {
    const [r, g, b] = linearRgb(color);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(first), luminance(second)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The colour as CSS writes it. */
export const css = ({ l, c, h }) => `oklch(${+(l * 100).toFixed(1)}% ${+c.toFixed(3)} ${+h.toFixed(3)})`;

// --- The night palette. ---

/**
 * Every colour night mode gives each variable: { '--color-slate-50': { l, c, h }, … }. `theme` lists the per-use
 * variables Tailwind must look up first, each standing for its --color- variable by day.
 * @param {Record<string, Record<string, Oklch>>} palette
 * @returns {{ night: Record<string, Oklch>, theme: string[] }}
 */
export function darkPalette(palette) {
  /** @type {Record<string, Oklch>} */
  const night = {};
  /** @type {string[]} */
  const theme = [];
  for (const name of NEUTRALS) {
    const scale = palette[name];
    for (const shade of SHADES) {
      const mirror = scale[NEUTRAL_MIRROR[shade]];
      night[`--color-${name}-${shade}`] = { l: NEUTRAL_LIGHTNESS[shade], c: mirror.c, h: mirror.h };
    }
    for (const [shade, l] of Object.entries(NEUTRAL_RAISED)) {
      theme.push(`--background-color-${name}-${shade}`);
      night[`--background-color-${name}-${shade}`] = { l, c: scale[700].c, h: scale[700].h };
    }
    theme.push(`--background-color-${name}-950`);
    night[`--background-color-${name}-950`] = scale[950];
  }
  for (const use of ['background', 'border']) {
    theme.push(`--${use}-color-white`);
    night[`--${use}-color-white`] = SURFACE;
  }
  for (const name of ACCENTS) {
    const scale = palette[name];
    for (const [shade, share] of Object.entries(TINT_SHARE)) night[`--color-${name}-${shade}`] = mix(scale[500], SURFACE, share);
    for (const shade of SHADES) {
      const [first, second] = TEXT_SHADE[shade];
      theme.push(`--text-color-${name}-${shade}`);
      night[`--text-color-${name}-${shade}`] = second === undefined ? scale[first] : mix(scale[first], scale[second], 0.5);
    }
  }
  return { night, theme };
}

/** The variable's colour by day: the --color- variable it stands for. */
const dayColor = (variable) => `var(--color-${variable.replace(/^--(background|border|text)-color-/, '')})`;

export function darkThemeCss(themeCss) {
  const palette = readPalette(themeCss);
  for (const name of [...NEUTRALS, ...ACCENTS]) {
    for (const shade of SHADES) if (!palette[name]?.[shade]) throw new Error(`theme.css has no --color-${name}-${shade}`);
  }
  const { night, theme } = darkPalette(palette);
  return [
    '/* Night mode: generated by scripts/generate-dark-theme.mjs from Tailwind\'s palette. Edit the script, not this file. */',
    '',
    '/* By day each per-use variable is its colour; Tailwind reads these before --color-*, so night mode can change one',
    '   use of a shade (its text, say) without the others. Tailwind writes out only the ones the app\'s classes use. */',
    '@theme {',
    ...theme.map(variable => `  ${variable}: ${dayColor(variable)};`),
    '}',
    '',
    '@media (prefers-color-scheme: dark) {',
    '  :root {',
    ...Object.entries(night).map(([variable, color]) => `    ${variable}: ${css(color)};`),
    '  }',
    '',
    '  /* A focus ring\'s offset gap is white unless a class colours it; at night it is the page. */',
    '  *, ::before, ::after {',
    '    --tw-ring-offset-color: var(--color-slate-50);',
    '  }',
    '}',
    '',
  ].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(OUTPUT_PATH, darkThemeCss(readFileSync(THEME_PATH, 'utf8')));
  console.log(`Wrote ${OUTPUT_PATH}`);
}
