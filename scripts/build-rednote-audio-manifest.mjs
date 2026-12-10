#!/usr/bin/env node
// Builds content/rednote-audio-manifest.json — the repo's copy of the RedNote original-audio accounting —
// from the audio prep lane's staging tree (~/workspace/rednote-dictprop/audio-staging by default, or the
// directory named on the command line). Each staging collection holds a timings.json with every sentence's
// status ('ok' with a cut clip, 'excluded-sourceText' with none, 'align-failed' with none); the manifest
// keeps exactly that accounting, per collection and sentence, and nothing else.
//
// The manifest is the single source of truth scripts/build-rednote-catalog.mjs validates the catalog and
// public/rednote-audio/ against: a sentence the manifest calls 'ok' gets its clip and its catalog `audio`
// field; any other status gets neither. Regenerate it only from a new staging batch, never by hand.
//
// Usage: node scripts/build-rednote-audio-manifest.mjs [stagingDir]
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const stagingDir = process.argv[2] ?? join(homedir(), 'workspace', 'rednote-dictprop', 'audio-staging');
const outFile = join(root, 'content', 'rednote-audio-manifest.json');

if (!existsSync(stagingDir)) {
  console.error(`build-rednote-audio-manifest: no staging directory at ${stagingDir}`);
  process.exit(1);
}

const stagingManifest = JSON.parse(readFileSync(join(stagingDir, 'manifest.json'), 'utf8'));
const collections = {};
const totals = { sentences: 0, ok: 0, 'excluded-sourceText': 0, 'align-failed': 0, 'low-confidence': 0 };

for (const entry of readdirSync(stagingDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isDirectory()) continue;
  const timings = JSON.parse(readFileSync(join(stagingDir, entry.name, 'timings.json'), 'utf8'));
  const sentences = {};
  for (const [sentenceId, record] of Object.entries(timings.sentences).sort(([a], [b]) => a.localeCompare(b))) {
    const kept = { status: record.status };
    if (record.method) kept.method = record.method;
    if (record.confidence) kept.confidence = record.confidence;
    sentences[sentenceId] = kept;
    totals.sentences += 1;
    if (record.status === 'ok') totals.ok += 1;
    else if (record.status === 'excluded-sourceText') totals['excluded-sourceText'] += 1;
    else if (record.status === 'align-failed') totals['align-failed'] += 1;
    else {
      console.error(`build-rednote-audio-manifest: unknown status ${JSON.stringify(record.status)} at ${entry.name}/${sentenceId}`);
      process.exit(1);
    }
    if (record.confidence === 'low') totals['low-confidence'] += 1;
  }
  collections[entry.name] = { sentences };
}

const manifest = {
  version: 1,
  generatedFrom: stagingManifest.generatedFrom,
  spec: stagingManifest.spec,
  totals,
  collections,
};
writeFileSync(outFile, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(
  `build-rednote-audio-manifest: wrote content/rednote-audio-manifest.json — ${Object.keys(collections).length} collection(s), ` +
  `${totals.sentences} sentence(s): ${totals.ok} ok, ${totals['excluded-sourceText']} excluded-sourceText, ` +
  `${totals['align-failed']} align-failed, ${totals['low-confidence']} low-confidence`,
);
