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
// Original audio is validated the same way, against content/rednote-audio-manifest.json (the audio lane's
// accounting, made by scripts/build-rednote-audio-manifest.mjs — the single source of truth for which lines
// have a clip). A line the manifest calls 'ok' must have its clip at public/rednote-audio/<collection>/<line>.mp3
// and gains the catalog's `audio` field here (fragments never carry it); a line with any other status
// ('excluded-sourceText', 'align-failed') must have neither clip nor field, a clip with no 'ok' line behind it
// fails, and so does a line or a manifest entry either side doesn't know. Any mismatch stops the merge.
//
// Usage: node scripts/build-rednote-catalog.mjs
import { createHash } from 'node:crypto';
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
const audioManifestFile = join(root, 'content', 'rednote-audio-manifest.json');
const audioDir = join(publicDir, 'rednote-audio');

const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);

let audioManifest;
try {
  audioManifest = JSON.parse(readFileSync(audioManifestFile, 'utf8'));
  if (audioManifest?.version !== 1 || typeof audioManifest.collections !== 'object' || audioManifest.collections === null) {
    throw new Error('not a version 1 manifest with collections');
  }
} catch (error) {
  console.error(`build-rednote-catalog: cannot use content/rednote-audio-manifest.json (${error.message}) — catalog NOT written`);
  process.exit(1);
}
/** Manifest entries accounted for by a fragment sentence, as '<collection id>/<sentence id>'. */
const audioAccounted = new Set();
/** Clips the catalog must carry, as '<collection id>/<sentence id>.mp3' under public/rednote-audio/. */
const audioExpectedFiles = new Set();
const audioCounts = { ok: 0, 'excluded-sourceText': 0, 'align-failed': 0 };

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
  /** This collection's clips, by sentence id: the catalog sentence gains the path as its `audio` field. */
  const audioBySentence = new Map();
  const manifestCollection = audioManifest.collections[id];
  if (!manifestCollection) fail(where, `audio manifest has no collection ${id}`);
  collection.sentences.forEach((sentence, index) => {
    const at = `${where} sentence ${sentence?.id ?? `#${index + 1}`}`;
    if (!sentence?.id || typeof sentence.id !== 'string') { fail(at, 'sentence has no id'); return; }
    if (sentenceIds.has(sentence.id)) fail(at, `duplicate sentence id ${sentence.id}`);
    sentenceIds.add(sentence.id);
    // Original audio, from the manifest alone (see the header): 'ok' → clip on disk and catalog field;
    // any other status → neither. A fragment carrying its own `audio` would fork that truth, so it fails.
    if ('audio' in sentence) fail(at, 'fragment sentence carries its own audio field; the audio manifest is the only source');
    const audioEntry = manifestCollection?.sentences?.[sentence.id];
    if (!audioEntry) {
      fail(at, `audio manifest has no entry for ${id}/${sentence.id}`);
    } else {
      audioAccounted.add(`${id}/${sentence.id}`);
      if (audioEntry.status === 'ok') {
        audioCounts.ok += 1;
        audioExpectedFiles.add(`${id}/${sentence.id}.mp3`);
        if (!existsSync(join(audioDir, id, `${sentence.id}.mp3`))) {
          fail(at, `audio manifest says ok but the clip is missing: public/rednote-audio/${id}/${sentence.id}.mp3`);
        } else {
          audioBySentence.set(sentence.id, `rednote-audio/${id}/${sentence.id}.mp3`);
        }
      } else if (audioEntry.status === 'excluded-sourceText' || audioEntry.status === 'align-failed') {
        audioCounts[audioEntry.status] += 1;
        if (existsSync(join(audioDir, id, `${sentence.id}.mp3`))) {
          fail(at, `audio manifest says ${audioEntry.status} but a clip exists: public/rednote-audio/${id}/${sentence.id}.mp3`);
        }
      } else {
        fail(at, `audio manifest has unknown status ${JSON.stringify(audioEntry.status)}`);
      }
    }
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

  collections.push({
    ...collection,
    // analysisRev: a short hash of the line's analysis, which the app stamps on the copies the learner's progress
    // records and favorites carry, so a changed analysis replaces those copies (views/RedNoteView refreshes them).
    sentences: collection.sentences.map(sentence => ({
      ...sentence,
      ...(audioBySentence.has(sentence.id) ? { audio: audioBySentence.get(sentence.id) } : {}),
      analysisRev: createHash('sha256').update(JSON.stringify(sentence.analysis)).digest('hex').slice(0, 12),
    })),
  });
}

// The manifest's side of the accounting: every entry must have met its fragment sentence above, and every
// clip on disk must be one an 'ok' entry expects — a leftover from a removed line fails like a missing one.
for (const [collectionId, manifestCollection] of Object.entries(audioManifest.collections)) {
  for (const sentenceId of Object.keys(manifestCollection.sentences ?? {})) {
    if (!audioAccounted.has(`${collectionId}/${sentenceId}`)) {
      fail('content/rednote-audio-manifest.json', `entry ${collectionId}/${sentenceId} has no fragment sentence`);
    }
  }
}
if (existsSync(audioDir)) {
  for (const entry of readdirSync(audioDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) { fail('public/rednote-audio', `unexpected entry ${entry.name}`); continue; }
    for (const file of readdirSync(join(audioDir, entry.name))) {
      if (!audioExpectedFiles.has(`${entry.name}/${file}`)) {
        fail('public/rednote-audio', `clip with no ok line behind it: ${entry.name}/${file}`);
      }
    }
  }
}
const manifestTotals = audioManifest.totals ?? {};
if (manifestTotals.ok !== audioCounts.ok ||
    manifestTotals['excluded-sourceText'] !== audioCounts['excluded-sourceText'] ||
    manifestTotals['align-failed'] !== audioCounts['align-failed']) {
  fail('content/rednote-audio-manifest.json',
    `totals disagree with the catalog: manifest ${JSON.stringify(manifestTotals)} vs counted ${JSON.stringify(audioCounts)}`);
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
console.log(`  original audio: ${audioCounts.ok} with clip, ${audioCounts['excluded-sourceText']} excluded-sourceText, ${audioCounts['align-failed']} align-failed (manifest totals agree)`);
for (const collection of collections) {
  console.log(`  ${collection.id} (${collection.source}): ${collection.sentences.length} sentence(s)`);
}
