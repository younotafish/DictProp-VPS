import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildCatalog } from '../../services/vocabCatalog.ts';
import type { SentenceAnalysis } from '../../types.ts';
import { EYE_GUNK_ANALYSIS } from '../support/word-analysis-fixture.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// A word's analysis is the sentence-lesson contract with the word as the line's text (scripts/build-vocab-catalog.mjs).
const analysis = (fastIpa = EYE_GUNK_ANALYSIS.pronunciation!.fastIpa): SentenceAnalysis => ({
  ...structuredClone(EYE_GUNK_ANALYSIS),
  pronunciation: { ...EYE_GUNK_ANALYSIS.pronunciation!, fastIpa },
  naturalSpeechIpa: fastIpa,
});
const EYE_GUNK_IPA = EYE_GUNK_ANALYSIS.pronunciation!.fastIpa;

const rawTheme = () => ({
  version: 1 as const,
  themes: [{
    id: 'body-fluids',
    theme: '身体分泌物',
    themeEn: 'Body fluids',
    title: '认识身体分泌物英语词汇表达',
    sourceLabel: '必背单词本 · 小红书',
    sourceUrl: 'https://www.rednote.com/discovery/item/x?type=video&xsec_source=pc_share',
    sourceKind: 'video' as const,
    accent: 'violet' as const,
    words: [
      { id: '01', word: 'eye gunk', ipa: EYE_GUNK_IPA, chinese: '眼屎', image: 'vocab/body-fluids/01.webp', analysis: analysis() },
      { id: '02', word: 'eye gunk', ipa: '/ˈɪrˌwæks/', chinese: '眼屎', image: 'vocab/body-fluids/02.webp', analysis: analysis('/ˈɪrˌwæks/') },
    ],
  }],
});

test('the catalog builder joins word ids to their theme and numbers them in order', () => {
  const themes = buildCatalog(rawTheme());
  assert.equal(themes.length, 1);
  assert.deepEqual(themes[0].words.map(word => [word.id, word.position]), [['body-fluids:01', 1], ['body-fluids:02', 2]]);
  assert.equal(themes[0].words[0].themeId, 'body-fluids');
  assert.equal(themes[0].words[0].themeTitle, '认识身体分泌物英语词汇表达');
});

test('the catalog builder carries a theme description through, and leaves it absent when unset', () => {
  const withNote = rawTheme();
  (withNote.themes[0] as { description?: string }).description = '本主题海报为 AI 生成。';
  assert.equal(buildCatalog(withNote)[0].description, '本主题海报为 AI 生成。');
  assert.equal(buildCatalog(rawTheme())[0].description, undefined);
});

test('the catalog builder refuses a word whose ipa is not its analysis fastIpa', () => {
  const catalog = rawTheme();
  catalog.themes[0].words[0].ipa = '/wrong/';
  assert.throws(() => buildCatalog(catalog), /invalid word/);
});

test('the catalog builder refuses a repeated word id within a theme and a repeated theme id', () => {
  const dupWord = rawTheme();
  dupWord.themes[0].words.push({ ...dupWord.themes[0].words[0] });
  assert.throws(() => buildCatalog(dupWord), /invalid word/);

  const dupTheme = rawTheme();
  dupTheme.themes.push(structuredClone(dupTheme.themes[0]));
  assert.throws(() => buildCatalog(dupTheme), /invalid theme/);
});

/** A scratch repo holding just the build script and its contract, so the real script runs end to end. */
function scratchRepo() {
  const root = mkdtempSync(join(tmpdir(), 'vocab-build-'));
  mkdirSync(join(root, 'scripts', 'offline'), { recursive: true });
  mkdirSync(join(root, 'content', 'vocab-source'), { recursive: true });
  mkdirSync(join(root, 'public', 'vocab', 'body-fluids'), { recursive: true });
  cpSync(join(repoRoot, 'scripts', 'build-vocab-catalog.mjs'), join(root, 'scripts', 'build-vocab-catalog.mjs'));
  mkdirSync(join(root, 'server', 'src'), { recursive: true });
  cpSync(join(repoRoot, 'scripts', 'offline', 'sentence-analysis-contract.mjs'), join(root, 'scripts', 'offline', 'sentence-analysis-contract.mjs'));
  cpSync(join(repoRoot, 'server', 'src', 'sentence-analysis.ts'), join(root, 'server', 'src', 'sentence-analysis.ts'));
  writeFileSync(join(root, 'public', 'vocab', 'body-fluids', '01.webp'), 'fake-webp');
  writeFileSync(join(root, 'public', 'vocab', 'body-fluids', '02.webp'), 'fake-webp');
  return root;
}

const runBuild = (root: string) =>
  spawnSync(process.execPath, [join(root, 'scripts', 'build-vocab-catalog.mjs')], { encoding: 'utf8' });

test('the build script merges a valid fragment and refuses a broken one without touching the catalog', () => {
  const root = scratchRepo();
  try {
    const fragment = { ...rawTheme().themes[0] };
    writeFileSync(join(root, 'content', 'vocab-source', 'body-fluids.json'), JSON.stringify(fragment));

    const ok = runBuild(root);
    assert.equal(ok.status, 0, ok.stderr);
    const catalog = JSON.parse(readFileSync(join(root, 'content', 'vocab-catalog.json'), 'utf8'));
    assert.equal(catalog.themes.length, 1);
    assert.equal(catalog.themes[0].words.length, 2);

    assert.match(catalog.themes[0].words[0].analysisRev, /^[0-9a-f]{12}$/, 'each word is stamped with its analysis version');

    const brokenFragment = { ...fragment, words: [{ ...fragment.words[0], analysis: { ...analysis(), translation: '' } }, fragment.words[1]] };
    writeFileSync(join(root, 'content', 'vocab-source', 'body-fluids.json'), JSON.stringify(brokenFragment));
    const refused = runBuild(root);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /body-fluids.*01/);
    // The good catalog stands.
    assert.equal(JSON.parse(readFileSync(join(root, 'content', 'vocab-catalog.json'), 'utf8')).themes[0].words.length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the build script keeps a string description and refuses a non-string one', () => {
  const root = scratchRepo();
  try {
    const fragment = { ...rawTheme().themes[0], description: '本主题海报为 AI 生成。' };
    writeFileSync(join(root, 'content', 'vocab-source', 'body-fluids.json'), JSON.stringify(fragment));
    const ok = runBuild(root);
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(JSON.parse(readFileSync(join(root, 'content', 'vocab-catalog.json'), 'utf8')).themes[0].description, '本主题海报为 AI 生成。');

    const badFragment = { ...fragment, description: 42 };
    writeFileSync(join(root, 'content', 'vocab-source', 'body-fluids.json'), JSON.stringify(badFragment));
    const refused = runBuild(root);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /description must be a non-empty string/);
    // The good catalog stands.
    assert.equal(JSON.parse(readFileSync(join(root, 'content', 'vocab-catalog.json'), 'utf8')).themes[0].description, '本主题海报为 AI 生成。');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the build script refuses a grammar excerpt that is not in the word', () => {
  const root = scratchRepo();
  try {
    const fragment = { ...rawTheme().themes[0] };
    const off = analysis();
    const grammar = off.grammar!;
    off.grammar = { ...grammar, points: [{ ...grammar.points[0], excerpt: 'earwax' }] };
    fragment.words = [{ ...fragment.words[0], analysis: off }, fragment.words[1]];
    writeFileSync(join(root, 'content', 'vocab-source', 'body-fluids.json'), JSON.stringify(fragment));
    const refused = runBuild(root);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /grammar excerpt not found verbatim/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the build script refuses an ipa mismatch and an empty source directory', () => {
  const root = scratchRepo();
  try {
    assert.equal(runBuild(root).status, 1, 'no fragments: nothing to merge');

    const fragment = { ...rawTheme().themes[0] };
    fragment.words = [{ ...fragment.words[0], ipa: '/wrong/' }, fragment.words[1]];
    writeFileSync(join(root, 'content', 'vocab-source', 'body-fluids.json'), JSON.stringify(fragment));
    const refused = runBuild(root);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /ipa must equal/);
    assert.equal(existsSync(join(root, 'content', 'vocab-catalog.json')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
