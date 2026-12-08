#!/usr/bin/env node
// Merges the RedNote Scenes fragments (content/rednote-source/<collectionId>.json, one collection object each,
// written by the content lane per ~/workspace/rednote-dictprop/SPEC.md) into content/rednote-catalog.json, the
// catalog services/rednoteCatalog.ts bundles.
//
// Every sentence's analysis must pass the detailed sentence-analysis contract
// (scripts/offline/sentence-analysis-contract.mjs, the server's own hasCompleteSentenceAnalysis), every grammar
// point's excerpt must be found verbatim in the sentence's text, the sentence's ipa must be the analysis's
// fastIpa, and the sentence's frame must exist under public/. Any failure names the collection and the sentence
// and stops the merge without writing the catalog.
//
// Usage: node scripts/build-rednote-catalog.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isDetailedSentenceAnalysis,
  sentenceGrammarExcerptMatchesText,
} from './offline/sentence-analysis-contract.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = join(root, 'content', 'rednote-source');
const publicDir = join(root, 'public');
const outFile = join(root, 'content', 'rednote-catalog.json');

const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);

const files = existsSync(sourceDir)
  ? readdirSync(sourceDir).filter(name => name.endsWith('.json')).sort()
  : [];
if (files.length === 0) {
  console.error(`build-rednote-catalog: no fragments in ${sourceDir} — nothing to merge`);
  process.exit(1);
}

const collections = [];
const collectionIds = new Set();

/** Each source's collection ids start with its own prefix: 'betty-ep01', 'live-lep001', and so on. */
const SOURCE_ID_PREFIX = { betty: 'betty-', live: 'live-', yanziyong: 'yanziyong-', kiki: 'kiki-', ning: 'ning-', fulumi: 'fulumi-' };

for (const file of files) {
  const where = `content/rednote-source/${file}`;
  let collection;
  try {
    collection = JSON.parse(readFileSync(join(sourceDir, file), 'utf8'));
  } catch (error) {
    fail(where, `not valid JSON (${error.message})`);
    continue;
  }
  const id = collection?.id;
  if (!id || typeof id !== 'string') { fail(where, 'collection has no id'); continue; }
  if (file !== `${id}.json`) fail(where, `file name must be ${id}.json`);
  if (collectionIds.has(id)) fail(where, `duplicate collection id ${id}`);
  collectionIds.add(id);
  if (!Object.hasOwn(SOURCE_ID_PREFIX, collection.source)) {
    fail(where, `source must be one of ${Object.keys(SOURCE_ID_PREFIX).join(', ')}, got ${JSON.stringify(collection.source)}`);
  } else if (!id.startsWith(SOURCE_ID_PREFIX[collection.source])) {
    fail(where, `id ${id} must start with ${SOURCE_ID_PREFIX[collection.source]}`);
  }
  for (const field of ['title', 'eyebrow', 'description', 'level', 'accent', 'sourceUrl']) {
    if (typeof collection[field] !== 'string' || collection[field].length === 0) {
      fail(where, `collection ${field} must be a non-empty string`);
    }
  }
  if (!Array.isArray(collection.sentences) || collection.sentences.length === 0) {
    fail(where, 'sentences must be a non-empty array');
    continue;
  }

  const sentenceIds = new Set();
  collection.sentences.forEach((sentence, index) => {
    const at = `${where} sentence ${sentence?.id ?? `#${index + 1}`}`;
    if (!sentence?.id || typeof sentence.id !== 'string') { fail(at, 'sentence has no id'); return; }
    if (sentenceIds.has(sentence.id)) fail(at, `duplicate sentence id ${sentence.id}`);
    sentenceIds.add(sentence.id);
    if (typeof sentence.text !== 'string' || sentence.text.trim().length === 0) { fail(at, 'text is empty'); return; }
    if (typeof sentence.focus !== 'string' ||
        !sentence.text.toLocaleLowerCase('en-US').includes(sentence.focus.toLocaleLowerCase('en-US'))) {
      fail(at, `focus ${JSON.stringify(sentence.focus)} is not in the text`);
    }
    if (!Array.isArray(sentence.sourcePanels) || sentence.sourcePanels.length === 0 ||
        !sentence.sourcePanels.every(panel => Number.isInteger(panel) && panel > 0)) {
      fail(at, 'sourcePanels must be a non-empty array of positive panel numbers');
    }
    if (typeof sentence.image !== 'string' || !sentence.image.startsWith(`rednote/${id}/`)) {
      fail(at, `image must live under rednote/${id}/, got ${JSON.stringify(sentence.image)}`);
    } else if (!existsSync(join(publicDir, sentence.image))) {
      fail(at, `image file is missing: public/${sentence.image}`);
    }
    const analysis = sentence.analysis;
    if (!isDetailedSentenceAnalysis(analysis)) {
      fail(at, 'analysis does not pass isDetailedSentenceAnalysis (complete detailed analysis required)');
      return;
    }
    if (analysis.naturalSpeechIpa !== analysis.pronunciation.fastIpa) {
      fail(at, 'analysis.naturalSpeechIpa must equal analysis.pronunciation.fastIpa');
    }
    if (sentence.ipa !== analysis.pronunciation.fastIpa) {
      fail(at, `ipa must equal analysis.pronunciation.fastIpa (${analysis.pronunciation.fastIpa})`);
    }
    for (const point of analysis.grammar.points) {
      if (!sentenceGrammarExcerptMatchesText(sentence.text, point.excerpt)) {
        fail(at, `grammar excerpt not found verbatim in the text: ${JSON.stringify(point.excerpt)} (${point.label})`);
      }
    }
  });

  collections.push(collection);
}

if (problems.length > 0) {
  console.error(`build-rednote-catalog: ${problems.length} problem(s), catalog NOT written:`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

// Betty first, then Live English, then the newer sources in the order they joined, each in id order: the
// index page groups by source in this order.
const sourceOrder = { betty: 0, live: 1, yanziyong: 2, kiki: 3, ning: 4, fulumi: 5 };
collections.sort((a, b) =>
  (sourceOrder[a.source] - sourceOrder[b.source]) || a.id.localeCompare(b.id));

const catalog = { version: 1, collections };
writeFileSync(outFile, `${JSON.stringify(catalog, null, 2)}\n`);
const sentenceCount = collections.reduce((total, collection) => total + collection.sentences.length, 0);
console.log(`build-rednote-catalog: wrote content/rednote-catalog.json — ${collections.length} collection(s), ${sentenceCount} sentence(s)`);
for (const collection of collections) {
  console.log(`  ${collection.id} (${collection.source}): ${collection.sentences.length} sentence(s)`);
}
