import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { isDetailedWordAnalysis } from '../../scripts/offline/word-analysis-contract.mjs';
import { buildCatalog } from '../../services/vocabCatalog.ts';
import type { WordAnalysis } from '../../types.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function analysis(overrides: Partial<WordAnalysis> = {}): WordAnalysis {
  return {
    sense: 'noun: the stuff that collects in the corners of the eyes',
    definition: 'The yellowish substance that collects in the corners of the eyes during sleep.',
    forms: [],
    wordFamily: [{ word: 'gunky', pos: 'adj', chinese: '黏糊糊的' }],
    antonyms: [],
    confusables: ['crud', 'goop'],
    register: { level: '日常口语', explanation: 'The everyday word; doctors say rheum.' },
    americanEnglish: {
      status: 'american',
      explanation: 'The usual American word for it.',
      evidence: ['US dictionaries list “eye gunk” as informal American.'],
    },
    synonyms: ['sleep', 'rheum'],
    examples: ['I woke up with eye gunk in the corners of my eyes.', 'Wipe the eye gunk away with a warm cloth.'],
    history: 'Gunk is American slang from the 1920s, probably from a trade name for a cleaning compound.',
    mnemonic: 'Gunk is any sticky mess — this is the eye kind, stuck in the corner.',
    imagePrompt: 'A close-up cartoon of a sleepy eye with a small crusty yellow blob in its inner corner, soft morning light.',
    pronunciation: { slowIpa: '/ˈaɪ ˈɡʌŋk/', fastIpa: '/aɪ ˈɡʌŋk/', notes: 'The two words run together.' },
    usageNotes: 'Informal; fine with family, odd in a clinic.',
    ...overrides,
  };
}

test('a complete word analysis passes the contract', () => {
  assert.equal(isDetailedWordAnalysis(analysis()), true);
  // Synonyms may honestly be empty, and so may the other lists.
  assert.equal(isDetailedWordAnalysis(analysis({ synonyms: [], forms: [], wordFamily: [], antonyms: [], confusables: [] })), true);
});

test('the contract refuses an analysis with any piece missing or off-contract', () => {
  // Off-list enum values are poked in after construction: the typed helper would refuse them at compile time.
  const offLevel = analysis();
  (offLevel.register as { level: string }).level = '俚语';
  const offStatus = analysis();
  (offStatus.americanEnglish as { status: string }).status = 'not_american';
  const broken: [string, unknown][] = [
    ['no analysis', null],
    ['empty definition', analysis({ definition: '  ' })],
    ['a short definition', analysis({ definition: 'Eye goo.' })],
    ['a short sense', analysis({ sense: 'n.' })],
    ['a register level off the list', offLevel],
    ['an empty register explanation', analysis({ register: { level: '中性', explanation: '' } })],
    ['an american status off the list', offStatus],
    ['no american evidence', analysis({ americanEnglish: { status: 'shared', explanation: 'x', evidence: [] } })],
    ['one example', analysis({ examples: ['Only one.'] })],
    ['three examples', analysis({ examples: ['One.', 'Two.', 'Three.'] })],
    ['an empty pronunciation note', analysis({ pronunciation: { slowIpa: '/a/', fastIpa: '/a/', notes: '' } })],
    ['empty usage notes', analysis({ usageNotes: '' })],
    ['a short history', analysis({ history: 'From Latin.' })],
    ['a short mnemonic', analysis({ mnemonic: 'Sticky.' })],
    ['a short image prompt', analysis({ imagePrompt: 'An eye with gunk.' })],
    ['a word family entry without Chinese', analysis({ wordFamily: [{ word: 'gunky', pos: 'adj', chinese: 'sticky' }] })],
    ['an empty string in the forms', analysis({ forms: [''] })],
    // The retired shallow field: an analysis still carrying it was never migrated to the full standard.
    ['a leftover memoryHook', { ...analysis(), memoryHook: 'Gunk is any sticky mess.' }],
  ];
  for (const [name, value] of broken) assert.equal(isDetailedWordAnalysis(value), false, name);
});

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
      { id: '01', word: 'eye gunk', ipa: '/aɪ ˈɡʌŋk/', chinese: '眼屎', image: 'vocab/body-fluids/01.webp', analysis: analysis() },
      { id: '02', word: 'earwax', ipa: '/ˈɪrˌwæks/', chinese: '耳屎', image: 'vocab/body-fluids/02.webp', analysis: analysis({ pronunciation: { slowIpa: '/ˈɪrˌwæks/', fastIpa: '/ˈɪrˌwæks/', notes: 'Two clear beats.' } }) },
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
  cpSync(join(repoRoot, 'scripts', 'offline', 'word-analysis-contract.mjs'), join(root, 'scripts', 'offline', 'word-analysis-contract.mjs'));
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

    const brokenFragment = { ...fragment, words: [{ ...fragment.words[0], analysis: analysis({ examples: ['Only one.'] }) }, fragment.words[1]] };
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
