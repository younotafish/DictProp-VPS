#!/usr/bin/env node
// Merges the themed-vocabulary fragments (content/vocab-source/<themeId>.json, one theme object each, written
// by the content lane) into content/vocab-catalog.json, the catalog services/vocabCatalog.ts bundles.
//
// Every word's analysis must pass the detailed word-analysis contract (scripts/offline/word-analysis-contract.mjs),
// the word's ipa must be the analysis's fastIpa, and the word's picture must exist under public/vocab/<themeId>/.
// Any failure names the theme and the word and stops the merge without writing the catalog, as with the RedNote
// catalog. With no fragments there is nothing to merge, so the checked-in catalog stands.
//
// Usage: node scripts/build-vocab-catalog.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDetailedWordAnalysis } from './offline/word-analysis-contract.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = join(root, 'content', 'vocab-source');
const publicDir = join(root, 'public');
const outFile = join(root, 'content', 'vocab-catalog.json');

const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);

const files = existsSync(sourceDir)
  ? readdirSync(sourceDir).filter(name => name.endsWith('.json')).sort()
  : [];
if (files.length === 0) {
  console.error(`build-vocab-catalog: no fragments in ${sourceDir} — nothing to merge`);
  process.exit(1);
}

/** The accents a theme may take: the keys of views/reading/realLifeStyle.ts's collectionStyle. */
const ACCENTS = ['indigo', 'emerald', 'amber', 'rose', 'sky', 'violet'];
const SOURCE_KINDS = ['video', 'note'];

const themes = [];
const themeIds = new Set();

for (const file of files) {
  const where = `content/vocab-source/${file}`;
  let theme;
  try {
    theme = JSON.parse(readFileSync(join(sourceDir, file), 'utf8'));
  } catch (error) {
    fail(where, `not valid JSON (${error.message})`);
    continue;
  }
  const id = theme?.id;
  if (!id || typeof id !== 'string') { fail(where, 'theme has no id'); continue; }
  if (file !== `${id}.json`) fail(where, `file name must be ${id}.json`);
  if (themeIds.has(id)) fail(where, `duplicate theme id ${id}`);
  themeIds.add(id);
  for (const field of ['theme', 'themeEn', 'title', 'sourceLabel', 'sourceUrl']) {
    if (typeof theme[field] !== 'string' || theme[field].length === 0) {
      fail(where, `theme ${field} must be a non-empty string`);
    }
  }
  if (theme.description !== undefined && (typeof theme.description !== 'string' || theme.description.length === 0)) {
    fail(where, 'theme description must be a non-empty string when present');
  }
  if (!SOURCE_KINDS.includes(theme.sourceKind)) {
    fail(where, `sourceKind must be one of ${SOURCE_KINDS.join(', ')}, got ${JSON.stringify(theme.sourceKind)}`);
  }
  if (!ACCENTS.includes(theme.accent)) {
    fail(where, `accent must be one of ${ACCENTS.join(', ')}, got ${JSON.stringify(theme.accent)}`);
  }
  if (!Array.isArray(theme.words) || theme.words.length === 0) {
    fail(where, 'words must be a non-empty array');
    continue;
  }

  const wordIds = new Set();
  theme.words.forEach((word, index) => {
    const at = `${where} word ${word?.id ?? `#${index + 1}`}`;
    if (!word?.id || typeof word.id !== 'string') { fail(at, 'word has no id'); return; }
    if (wordIds.has(word.id)) fail(at, `duplicate word id ${word.id}`);
    wordIds.add(word.id);
    for (const field of ['word', 'ipa', 'chinese']) {
      if (typeof word[field] !== 'string' || word[field].trim().length === 0) {
        fail(at, `${field} must be a non-empty string`);
      }
    }
    if (typeof word.image !== 'string' || !word.image.startsWith(`vocab/${id}/`)) {
      fail(at, `image must live under vocab/${id}/, got ${JSON.stringify(word.image)}`);
    } else if (!existsSync(join(publicDir, word.image))) {
      fail(at, `image file is missing: public/${word.image}`);
    }
    const analysis = word.analysis;
    if (!isDetailedWordAnalysis(analysis)) {
      fail(at, 'analysis does not pass isDetailedWordAnalysis (complete detailed word analysis required)');
      return;
    }
    if (typeof word.ipa === 'string' && word.ipa !== analysis.pronunciation.fastIpa) {
      fail(at, `ipa must equal analysis.pronunciation.fastIpa (${analysis.pronunciation.fastIpa})`);
    }
  });

  themes.push(theme);
}

if (problems.length > 0) {
  console.error(`build-vocab-catalog: ${problems.length} problem(s), catalog NOT written:`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

// Themes in id order: the index page lists them as they come.
themes.sort((a, b) => a.id.localeCompare(b.id));

const catalog = { version: 1, themes };
writeFileSync(outFile, `${JSON.stringify(catalog, null, 2)}\n`);
const wordCount = themes.reduce((total, theme) => total + theme.words.length, 0);
console.log(`build-vocab-catalog: wrote content/vocab-catalog.json — ${themes.length} theme(s), ${wordCount} word(s)`);
for (const theme of themes) {
  console.log(`  ${theme.id} (${theme.theme}): ${theme.words.length} word(s)`);
}
