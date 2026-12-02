import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NoticePill } from '../../components/NoticePill.tsx';
import {
  ACCENTS, contrast, darkPalette, darkThemeCss, hex, NEUTRALS, readPalette, SURFACE, THEME_PATH,
} from '../../scripts/generate-dark-theme.mjs';
import { readRepoFile, repoPath } from '../support/paths.ts';

// Night mode follows the system's light or dark setting (prefers-color-scheme), with no switch in the app. The
// components keep their light classes; src/dark-theme.css, written by scripts/generate-dark-theme.mjs, repaints the
// palette while the system is dark. No browser renders on the machine these tests run on, so they check the rules,
// what Tailwind makes of them, and the contrast of the colours they produce.

type Oklch = { l: number; c: number; h: number };
const themeCss = readFileSync(THEME_PATH, 'utf8');
const palette = readPalette(themeCss);
const { night } = darkPalette(palette);
const WHITE: Oklch = { l: 1, c: 0, h: 0 };
const PAGE = night['--color-slate-50'];

test('src/dark-theme.css is what the generator writes from the installed Tailwind palette', () => {
  assert.equal(readRepoFile('src/dark-theme.css'), darkThemeCss(themeCss),
    'run node scripts/generate-dark-theme.mjs and commit src/dark-theme.css');
});

test('the colour arithmetic agrees with known sRGB values', () => {
  assert.equal(hex(palette.slate[900]), '#0f172b', "Tailwind's slate-900 (v3's #0f172a, within rounding)");
  assert.equal(hex(palette.indigo[600]), '#4f39f6');
  assert.equal(hex(WHITE), '#ffffff');
  assert.equal(contrast(WHITE, { l: 0, c: 0, h: 0 }).toFixed(0), '21');
});

test('the stylesheet loads night mode and follows the system scheme', () => {
  const css = readRepoFile('src/index.css');
  assert.match(css, /^@import "tailwindcss" source\(none\);\n(?:\/\*.*\*\/\n)?@import "\.\/dark-theme\.css";$/m);
  assert.match(css, /:root \{\s*color-scheme: light dark;\s*\}/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b/i, 'colours come from the palette variables, so night mode repaints them');
  const dark = readRepoFile('src/dark-theme.css');
  assert.match(dark, /^@media \(prefers-color-scheme: dark\) \{\n {2}:root \{$/m);
  for (const variable of ['--background-color-white', '--border-color-white', '--color-slate-50', '--color-indigo-50', '--text-color-indigo-600']) {
    assert.match(dark, new RegExp(`^ {4}${variable}: oklch\\(`, 'm'), variable);
  }
  assert.doesNotMatch(dark, /--color-white:/, 'white ink (text-white on coloured buttons) stays white');
});

test('the browser chrome has a light and a dark theme colour, the dark one night mode\'s page colour', () => {
  const html = readRepoFile('index.html');
  assert.match(html, /<meta name="color-scheme" content="light dark" \/>/);
  assert.match(html, /<meta name="theme-color" media="\(prefers-color-scheme: light\)" content="#4f46e5" \/>/);
  const dark = html.match(/<meta name="theme-color" media="\(prefers-color-scheme: dark\)" content="(#[0-9a-f]{6})" \/>/);
  assert.ok(dark, 'a theme-color for dark mode');
  assert.equal(dark[1], hex(PAGE));
  assert.doesNotMatch(html, /<meta name="theme-color" content=/, 'no theme colour without a scheme, which would win in both');
});

test('Tailwind reads backgrounds, borders and text through the per-use variables night mode sets', async () => {
  const require = createRequire(repoPath('package.json'));
  const postcss = require('postcss');
  const tailwind = require('@tailwindcss/postcss');
  const entry = repoPath('src/index.css');
  const { css } = await postcss([tailwind()]).process(readFileSync(entry, 'utf8'), { from: entry });
  const rule = (selector: string) => css.match(new RegExp(`^ *${selector.replace(/[.\\/:]/g, match => `\\${match}`)} \\{\\n([^}]*)\\}`, 'm'))?.[1].trim();
  assert.equal(rule('.bg-white'), 'background-color: var(--background-color-white);');
  assert.equal(rule('.text-white'), 'color: var(--color-white);', 'white text keeps plain white');
  assert.equal(rule('.text-indigo-600'), 'color: var(--text-color-indigo-600);');
  assert.equal(rule('.bg-indigo-600'), 'background-color: var(--color-indigo-600);', 'a coloured button keeps its colour');
  assert.equal(rule('.bg-slate-900'), 'background-color: var(--background-color-slate-900);');
  assert.equal(rule('.text-slate-900'), 'color: var(--color-slate-900);');
  assert.equal(rule('.border-slate-200'), 'border-color: var(--color-slate-200);');
  assert.match(css, /--text-color-indigo-600: var\(--color-indigo-600\);/, 'by day the variable is the ordinary colour');
  assert.match(css, /@media \(prefers-color-scheme: dark\) \{\s*:root \{\s*--color-slate-50: oklch/);
  assert.match(css, /color-scheme: light dark;/);
});

test('every colour the client\'s classes name is one night mode repaints', () => {
  const handled = new Set([...NEUTRALS, ...ACCENTS, 'white', 'black']);
  const sources = [...readRepoFile('src/index.css').matchAll(/^@source "\.\.\/([^"]+)";$/gm)].map(match => match[1]);
  const names = new Set<string>();
  const arbitrary: string[] = [];
  const walk = (path: string) => {
    for (const entry of readdirSync(repoPath(path), { withFileTypes: true })) {
      const child = `${path}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (/\.(tsx?|html)$/.test(entry.name)) scan(child);
    }
  };
  const scan = (path: string) => {
    const text = readRepoFile(path);
    for (const match of text.matchAll(/(?<![\w-])(?:bg|text|border|ring|from|via|to|divide|outline|fill|stroke|shadow|decoration|accent|placeholder)-([a-z]+)-(?:50|[1-9]00|950)\b/g)) names.add(match[1]);
    for (const line of text.split('\n')) {
      if (/(?<![\w-])(?:bg|text|border|from|via|to|ring|fill|stroke)-\[(?:#|rgb|hsl|oklch)/.test(line) && !/dark:/.test(line)) arbitrary.push(`${path}: ${line.trim()}`);
    }
  };
  for (const source of sources) {
    if (/\.(tsx?|html)$/.test(source)) scan(source);
    else walk(source);
  }
  assert.ok(names.has('slate') && names.has('indigo'));
  assert.deepEqual([...names].filter(name => !handled.has(name)), []);
  assert.deepEqual(arbitrary, [], 'a literal colour class needs a dark: partner, since night mode cannot repaint it');
});

test('night mode text reads on its surfaces', () => {
  const surfaces = { card: SURFACE, page: PAGE, fill: night['--color-slate-100'] };
  for (const [name, surface] of Object.entries(surfaces)) {
    for (const shade of [600, 700, 800, 900]) assert.ok(contrast(night[`--color-slate-${shade}`], surface) >= 7, `text-slate-${shade} on ${name}`);
    assert.ok(contrast(night['--color-slate-500'], surface) >= 4.5, `text-slate-500 on ${name}`);
    assert.ok(contrast(night['--color-slate-400'], surface) >= 3.5, `text-slate-400 on ${name}`);
  }
  const BLACK: Oklch = { l: 0, c: 0, h: 0 };
  const lift = (color: Oklch) => contrast(color, BLACK);
  assert.ok(lift(PAGE) < lift(SURFACE) && lift(SURFACE) < lift(night['--color-slate-100']), 'the page sits below the cards, their fills above');
  for (const shade of [600, 700, 800, 900]) {
    assert.ok(contrast(WHITE, night[`--background-color-slate-${shade}`]) >= 4.5, `white on the raised bg-slate-${shade}`);
  }
  for (const name of ACCENTS) {
    const text = (shade: number) => night[`--text-color-${name}-${shade}`];
    for (const shade of [600, 700, 800, 900]) {
      assert.ok(contrast(text(shade), SURFACE) >= 4.5, `text-${name}-${shade} on a card`);
      assert.ok(contrast(text(shade), night[`--color-${name}-50`]) >= 4.5, `text-${name}-${shade} on bg-${name}-50`);
      assert.ok(contrast(text(shade), night[`--color-${name}-100`]) >= 4.5, `text-${name}-${shade} on bg-${name}-100`);
    }
    assert.ok(contrast(text(500), SURFACE) >= 4.5, `text-${name}-500 on a card`);
    assert.ok(contrast(text(300), SURFACE) >= 3, `text-${name}-300, a faint icon, on a card`);
    for (const shade of [400, 500, 600, 700, 800, 900, 950]) {
      assert.equal(night[`--color-${name}-${shade}`], undefined, `bg-${name}-${shade}, a coloured button behind white text, keeps its colour`);
    }
  }
});

test('the dark notice keeps its actions readable on the raised grey night mode gives it', () => {
  const html = renderToStaticMarkup(createElement(NoticePill, {
    tone: 'dark', children: 'Deleted', actions: [{ label: 'Undo', onClick: () => {} }, { label: 'Dismiss', onClick: () => {}, dismiss: true }],
  }));
  assert.match(html, /class="[^"]*\btext-indigo-300 dark:text-indigo-200\b/);
  assert.match(html, /class="[^"]*\btext-slate-400 dark:text-white\/70\b/);
  assert.ok(contrast(night['--text-color-indigo-200'], night['--background-color-slate-800']) >= 4.5);
});
