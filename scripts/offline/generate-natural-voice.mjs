#!/usr/bin/env node

// Renders the Natural speech style (scripts/offline/natural-voice.mjs) for the sentences the app speaks: the learner's
// own saved sentences (a decrypted corpus export), the cards' example sentences (the cycle's example source and its
// analyses) and any other list (Real Life, the essays), into a source root that prepare-offline-audio-wave.mjs and
// dispatch-staged-offline-audio.sh publish with `audio-import`. For each sentence it writes its spoken form (numbers in words), makes takes with the
// voice-design model, checks each (Whisper large-v3-turbo for the words and their timings, natural-voice-check.py for
// phonemes and the voice), keeps the best, and records the outcome, so a rerun resumes and skips what's done.
// curl is the only outbound client this Mac allows; the API key reaches it through a private header file.
//
// Usage: node scripts/offline/generate-natural-voice.mjs [--corpus <export.json>] [--examples <source.json>
//          --analyses <analysis-cache.json>] [--sentences <list.json>] [--output <dir>] [--limit N] [--concurrency 6]
//          [--require-ipa] [--python <python>] [--ffmpeg <ffmpeg>]

import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripSentenceMarkers } from '../../server/src/shared/sentence-markers.ts';
import {
  CHAT_URL, NATURAL_VOICE, SPOKEN_FORM_MODEL, SPOKEN_FORM_SYSTEM, VOICE_DESCRIPTION, VOICE_DESIGN_URL, WHISPER_URL,
  chooseTake, hasHeteronym, keepsWords, letterErrorRate, needsSpokenForm, phonemeErrorRate, timingsFromWhisper,
} from './natural-voice.mjs';
import { readJson, writePrivateJson } from './offline-io.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const option = (name, fallback = '') => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
};
const corpusPath = option('--corpus');
const examplesPath = option('--examples');
const analysesPath = option('--analyses');
const extraPath = option('--sentences');
if (!corpusPath && !examplesPath && !extraPath) {
  throw new Error('give --corpus <decrypted corpus export>, --examples <example source> --analyses <analysis cache>, or --sentences <list>');
}
if (Boolean(examplesPath) !== Boolean(analysesPath)) throw new Error('--examples and --analyses go together');
const outputRoot = resolve(option('--output', join(REPO, 'data/offline-backfill/natural-voice')));
const limit = Math.max(0, Number(option('--limit', '0')) || 0);
const requireIpa = process.argv.includes('--require-ipa');
const concurrency = Math.min(12, Math.max(1, Number(option('--concurrency', '6')) || 6));
const python = option('--python', process.env.NATURAL_VOICE_PYTHON || join(process.env.HOME, '.cache/dictprop/local-vlm/bin/python'));
const ffmpeg = option('--ffmpeg', process.env.FFMPEG_BIN || 'ffmpeg');
/** Takes per sentence: more when it holds a heteronym, and a second round when none of the first is good enough. */
const TAKES = { base: 3, heteronym: 5, retry: 3 };

function envValue(name) {
  if (process.env[name]) return process.env[name];
  const path = join(REPO, '.env');
  if (!existsSync(path)) return '';
  const line = readFileSync(path, 'utf8').split(/\r?\n/).find(value => value.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim().replace(/^(['"])(.*)\1$/, '$2') : '';
}
const apiKey = envValue('DEEPINFRA_API_KEY');
if (!apiKey) throw new Error('DEEPINFRA_API_KEY is required');

const sha256 = data => createHash('sha256').update(data).digest('hex');
const ttsKey = text => sha256(`${NATURAL_VOICE}\n${text.trim()}`);
const log = message => process.stderr.write(`[${new Date().toISOString()}] ${message}\n`);

function run(command, args, { input, timeoutMs = 180_000 } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = []; const err = [];
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', chunk => out.push(chunk));
    child.stderr.on('data', chunk => err.push(chunk));
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolvePromise(Buffer.concat(out));
      else reject(new Error(`${command} exited ${code}: ${Buffer.concat(err).toString().slice(-400)}`));
    });
    child.stdin.end(input ?? '');
  });
}

const workRoot = join(outputRoot, 'work');
const stateRoot = join(outputRoot, 'state');
for (const dir of [outputRoot, workRoot, stateRoot, join(outputRoot, 'audio')]) mkdirSync(dir, { recursive: true, mode: 0o700 });

// One generator per output root: a long backfill run by hand holds it for hours, and the cycle's run, finding it
// held, renders nothing and leaves the cycle to publish what the backfill has rendered so far.
const lockPath = join(outputRoot, '.generator.lock');
function holderAlive(pid) {
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (probe) {
    return probe.code === 'EPERM';
  }
}
function takeLock() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(lockPath, `${process.pid}\n`, { flag: 'wx', mode: 0o600 });
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const holder = Number(readFileSync(lockPath, 'utf8').trim());
      if (holderAlive(holder)) return false;
      rmSync(lockPath, { force: true });
    }
  }
  return false;
}
if (!takeLock()) {
  log(`another generator (pid ${readFileSync(lockPath, 'utf8').trim()}) is rendering into ${outputRoot}; nothing to do here`);
  process.exit(0);
}
process.on('exit', () => {
  try { if (readFileSync(lockPath, 'utf8').trim() === String(process.pid)) rmSync(lockPath, { force: true }); } catch { /* gone */ }
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(130));
const headerDir = mkdtempSync(join(tmpdir(), 'dictprop-natural-'));
const header = join(headerDir, 'authorization');
writeFileSync(header, `Authorization: Bearer ${apiKey}\n`, { mode: 0o600 });

async function postJson(url, body, timeoutSeconds = 150) {
  const out = await run('curl', ['--silent', '--show-error', '--max-time', String(timeoutSeconds), '-H', `@${header}`,
    '-H', 'Content-Type: application/json', '--data-binary', '@-', url], { input: JSON.stringify(body), timeoutMs: (timeoutSeconds + 10) * 1000 });
  return JSON.parse(out.toString('utf8'));
}

async function retrying(label, attempt, tries = 4) {
  let last;
  for (let index = 0; index < tries; index++) {
    try { return await attempt(); } catch (error) {
      last = error;
      await new Promise(done => setTimeout(done, 2_000 * 2 ** index));
    }
  }
  throw new Error(`${label}: ${last?.message ?? last}`);
}

// The spoken form of each sentence, cached across runs.
const spokenCachePath = join(outputRoot, 'spoken-forms.json');
const spokenCache = existsSync(spokenCachePath) ? readJson(spokenCachePath) : {};
let spokenDirty = false;
async function spokenForm(text) {
  if (!needsSpokenForm(text)) return text;
  const id = sha256(text);
  if (spokenCache[id]) return spokenCache[id];
  let spoken = text;
  try {
    const reply = await retrying('spoken form', () => postJson(CHAT_URL, {
      model: SPOKEN_FORM_MODEL, temperature: 0, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: SPOKEN_FORM_SYSTEM }, { role: 'user', content: text }],
    }, 90), 3);
    const candidate = JSON.parse(reply.choices[0].message.content).spoken?.trim();
    if (keepsWords(text, candidate)) spoken = candidate;
  } catch (error) {
    log(`spoken form failed, speaking as written: ${error.message}`);
  }
  spokenCache[id] = spoken; spokenDirty = true;
  return spoken;
}

async function synthesize(spoken, path) {
  const reply = await retrying('voice design', () => postJson(VOICE_DESIGN_URL, { text: spoken, voice: VOICE_DESCRIPTION, output_format: 'wav' }));
  const encoded = String(reply?.audio ?? '').replace(/^data:[^,]*,/, '');
  if (!encoded) throw new Error(`voice design returned no audio: ${JSON.stringify(reply).slice(0, 200)}`);
  // The server's own transcode (server/src/tts/synthesis.ts): mono MP3 at 64 kbit/s, so Natural clips sit beside
  // the other styles' in size and loudness handling.
  await run(ffmpeg, ['-nostdin', '-loglevel', 'error', '-y', '-i', 'pipe:0', '-ac', '1', '-b:a', '64k', '-f', 'mp3', path],
    { input: Buffer.from(encoded, 'base64'), timeoutMs: 90_000 });
}

async function transcribe(path) {
  const out = await retrying('whisper', () => run('curl', ['--silent', '--show-error', '--fail', '--max-time', '120',
    '-H', `@${header}`, '-F', `audio=@${path}`, '-F', 'language=en', '-F', 'chunk_level=word', WHISPER_URL], { timeoutMs: 130_000 })
    .then(bytes => JSON.parse(bytes.toString('utf8'))));
  const durationSeconds = Number(out.input_length_ms) / 1000 || Number(out.duration) || 0;
  return { text: String(out.text ?? '').trim(), words: out.words ?? [], durationSeconds };
}

// The listening worker: one long-lived process, answering requests in order.
const checker = spawn(python, [join(HERE, 'natural-voice-check.py'), join(HERE, 'natural-voice-reference.mp3'), ffmpeg],
  { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, HF_HUB_DISABLE_TELEMETRY: '1', TRANSFORMERS_VERBOSITY: 'error' } });
const pending = new Map();
let checkerReady;
const ready = new Promise(done => { checkerReady = done; });
createInterface({ input: checker.stdout }).on('line', line => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.ready) { checkerReady(); return; }
  pending.get(message.id)?.(message);
  pending.delete(message.id);
});
checker.on('exit', code => {
  for (const settle of pending.values()) settle({ error: `checker exited ${code}` });
  pending.clear();
});
async function listen(path) {
  await ready;
  const id = randomUUID();
  return new Promise(done => {
    pending.set(id, done);
    checker.stdin.write(`${JSON.stringify({ id, path })}\n`);
  });
}

async function takeOf(sentence, spoken, dir, index) {
  const path = join(dir, `take-${index}.mp3`);
  if (!existsSync(path)) await synthesize(spoken, path);
  const [heard, check] = await Promise.all([transcribe(path), listen(path)]);
  const { durationSeconds } = heard;
  if (check.error) throw new Error(`check failed: ${check.error}`);
  const heardSpoken = /\d/.test(heard.text) ? await spokenForm(heard.text) : heard.text;
  return {
    index, path, durationSeconds, heard: heard.text, words: heard.words,
    letterErrorRate: Math.round(letterErrorRate(spoken, heardSpoken) * 1e4) / 1e4,
    phonemeErrorRate: sentence.ipa ? Math.round(phonemeErrorRate(sentence.ipa, check.phones) * 1e4) / 1e4 : NaN,
    speakerSimilarity: check.similarity,
  };
}

async function render(sentence) {
  const key = ttsKey(sentence.text);
  const statePath = join(stateRoot, `${key}.json`);
  if (existsSync(statePath)) return readJson(statePath).status;
  const dir = join(workRoot, key);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const spoken = await spokenForm(sentence.text);
  const words = (spoken.match(/[A-Za-z0-9']+/g) ?? []).length;
  const first = hasHeteronym(spoken) && sentence.ipa ? TAKES.heteronym : TAKES.base;
  let takes = await Promise.all(Array.from({ length: first }, (_, index) => takeOf(sentence, spoken, dir, index)));
  let { chosen, scored } = chooseTake(takes, { words });
  if (!chosen) {
    takes = takes.concat(await Promise.all(Array.from({ length: TAKES.retry }, (_, index) => takeOf(sentence, spoken, dir, first + index))));
    ({ chosen, scored } = chooseTake(takes, { words }));
  }
  const summary = scored.map(take => ({
    index: take.index, heard: take.heard, letterErrorRate: take.letterErrorRate, phonemeErrorRate: take.phonemeErrorRate,
    speakerSimilarity: take.speakerSimilarity, rate: take.rate, problems: take.problems,
  }));
  const record = { key, itemIds: sentence.itemIds, text: sentence.text, spoken, hasIpa: Boolean(sentence.ipa), takes: summary, at: Date.now() };
  if (chosen) {
    const prefix = key.slice(0, 2);
    const audioFile = `audio/${prefix}/${key}.mp3`;
    const timingsFile = `audio/${prefix}/${key}.json`;
    mkdirSync(join(outputRoot, 'audio', prefix), { recursive: true, mode: 0o700 });
    const timings = timingsFromWhisper(chosen.words);
    if (timings.length === 0) throw new Error('the chosen take has no word timings');
    writeFileSync(join(outputRoot, timingsFile), `${JSON.stringify(timings)}\n`, { mode: 0o600 });
    renameSync(chosen.path, join(outputRoot, audioFile));
    Object.assign(record, {
      status: 'ok', chosen: chosen.index, audioFile, timingsFile, durationSeconds: Math.round(chosen.durationSeconds * 1000) / 1000,
      audioSha256: sha256(readFileSync(join(outputRoot, audioFile))), timingsSha256: sha256(readFileSync(join(outputRoot, timingsFile))),
    });
  } else {
    record.status = 'failed';
  }
  writePrivateJson(statePath, record);
  rmSync(dir, { recursive: true, force: true });
  return record.status;
}

// The text the app speaks: markers stripped and trimmed, as the client keys its clips (services/api/tts.ts).
const spokenText = value => stripSentenceMarkers(String(value ?? '')).trim();
const ipaOf = value => (typeof value === 'string' && value.trim() ? value : null);

/** The learner's own saved sentences, newest first: the sentences being studied now get their voice first. */
function ownSentences(corpus) {
  const byText = new Map();
  for (const item of corpus.items ?? []) {
    if (item?.type !== 'sentence' || item.isDeleted) continue;
    const text = spokenText(item.data?.text);
    const entry = byText.get(text) ?? { text, itemIds: [], ipa: null, savedAt: 0 };
    entry.itemIds.push(item.id);
    entry.ipa ||= ipaOf(item.data?.analysis?.naturalSpeechIpa);
    entry.savedAt = Math.max(entry.savedAt, Number(item.savedAt) || 0);
    byText.set(text, entry);
  }
  return [...byText.values()].sort((a, b) => b.savedAt - a.savedAt);
}

/** The cards' example sentences (the cycle's example source), each with the IPA of the analysis made for that text. */
function exampleSentences(source, analyses) {
  const analysisById = new Map((analyses.entries ?? []).map(entry => [entry.id, entry]));
  return (source.sentences ?? []).map(sentence => {
    const analysis = analysisById.get(sentence.id);
    const ipa = analysis && analysis.textHash === sentence.textHash ? ipaOf(analysis.analysis?.naturalSpeechIpa) : null;
    return { text: spokenText(sentence.text), itemIds: [sentence.id], ipa };
  });
}

/** Any other sentences the app speaks (Real Life, the essays): `{ sentences: [{ text, ipa? }] }`, in that order. */
function extraSentences(list) {
  return (list.sentences ?? []).map(sentence => ({ text: spokenText(sentence.text), itemIds: [], ipa: ipaOf(sentence.ipa) }));
}

/** Every sentence to voice, once each, in the order given, the first IPA found kept. */
function allSentences() {
  const groups = [];
  if (corpusPath) groups.push(ownSentences(readJson(corpusPath)));
  if (examplesPath) groups.push(exampleSentences(readJson(examplesPath), readJson(analysesPath)));
  if (extraPath) groups.push(extraSentences(readJson(extraPath)));
  const byText = new Map();
  for (const sentence of groups.flat()) {
    if (!sentence.text || sentence.text.length > 900) continue;
    const seen = byText.get(sentence.text);
    if (seen) {
      seen.ipa ||= sentence.ipa;
      seen.itemIds.push(...sentence.itemIds);
    } else {
      byText.set(sentence.text, { ...sentence, itemIds: [...sentence.itemIds] });
    }
  }
  return [...byText.values()];
}

function writeManifest() {
  const entries = [];
  for (const name of readdirSync(stateRoot)) {
    if (!name.endsWith('.json')) continue;
    const record = readJson(join(stateRoot, name));
    if (record.status !== 'ok' || !existsSync(join(outputRoot, record.audioFile))) continue;
    entries.push({
      key: record.key, voice: NATURAL_VOICE, text: record.text, audioFile: record.audioFile, timingsFile: record.timingsFile,
      audioSha256: record.audioSha256, timingsSha256: record.timingsSha256, durationSeconds: record.durationSeconds,
    });
  }
  entries.sort((a, b) => a.key.localeCompare(b.key));
  writePrivateJson(join(outputRoot, 'manifest.json'), {
    version: 1, generatedAt: Date.now(), model: 'XiaomiMiMo/MiMo-V2.5-tts-voicedesign (natural-voice.mjs recipe)',
    aligner: 'openai/whisper-large-v3-turbo word timestamps', entries,
  });
  return entries.length;
}

const sentences = allSentences();
// A sentence with no state yet is rendered; with --require-ipa (the cycle), only once its analysis has reached the
// export, so its takes are checked against its IPA.
const todo = sentences.filter(sentence => !existsSync(join(stateRoot, `${ttsKey(sentence.text)}.json`)) &&
  (!requireIpa || sentence.ipa));
const queue = limit ? todo.slice(0, limit) : todo;
log(`${sentences.length} sentences, ${sentences.length - todo.length} already rendered, ${queue.length} to render now`);
const tally = { ok: 0, failed: 0, error: 0 };
let next = 0;
let lastManifest = Date.now();
async function worker() {
  while (next < queue.length) {
    const sentence = queue[next++];
    try {
      tally[await render(sentence)]++;
    } catch (error) {
      tally.error++;
      log(`error on "${sentence.text.slice(0, 60)}": ${error.message}`);
    }
    const done = tally.ok + tally.failed + tally.error;
    if (done % 25 === 0) {
      log(`${done}/${queue.length}: ${tally.ok} ok, ${tally.failed} without a good take, ${tally.error} errors`);
      if (spokenDirty) { writePrivateJson(spokenCachePath, spokenCache); spokenDirty = false; }
      if (Date.now() - lastManifest > 10 * 60_000) { writeManifest(); lastManifest = Date.now(); }
    }
  }
}
try {
  await Promise.all(Array.from({ length: concurrency }, worker));
} finally {
  if (spokenDirty) writePrivateJson(spokenCachePath, spokenCache);
  checker.stdin.end();
  rmSync(headerDir, { recursive: true, force: true });
}
const published = writeManifest();
log(`done: ${tally.ok} ok, ${tally.failed} without a good take, ${tally.error} errors; manifest holds ${published} clips`);
if (tally.ok === 0 && queue.length > 0) process.exitCode = 3;
