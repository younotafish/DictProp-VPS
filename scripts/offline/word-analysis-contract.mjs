// The detailed word analysis the themed-vocabulary catalog asks the content lane for: one entry per word of a
// theme (content/vocab-source/<themeId>.json), checked here so scripts/build-vocab-catalog.mjs and the tests
// share one rule. Unlike the sentence analysis, this contract is the catalog's own — no server code generates
// or stores a word analysis — so it lives with the offline scripts, as the sentence contract's re-export does.
//
// A word analysis is detailed when every field the word card's back shows is really there: a definition, the
// register call with its reason, the American-English call with evidence, exactly two examples, the slow and
// natural pronunciations with notes, usage notes and a memory hook. The word's own ipa is checked against the
// analysis's fastIpa by the build script, which knows the word.

/** The register levels a word analysis may call a word, from everyday speech to the clinic to the gutter. */
export const WORD_REGISTER_LEVELS = ['日常口语', '中性', '正式', '医学/专业', '粗俗'];

/** Where a word stands in American English: coined there, shared with British English, or leaning British. */
export const WORD_AMERICAN_STATUSES = ['american', 'shared', 'british-leaning'];

const isNonEmptyString = value => typeof value === 'string' && value.trim().length > 0;
const isNonEmptyStringArray = value =>
  Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString);
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

/** Whether `analysis` is a complete detailed word analysis, per the contract above. */
export function isDetailedWordAnalysis(analysis) {
  if (!isPlainObject(analysis)) return false;
  if (!isNonEmptyString(analysis.definition)) return false;

  const register = analysis.register;
  if (!isPlainObject(register)) return false;
  if (!WORD_REGISTER_LEVELS.includes(register.level)) return false;
  if (!isNonEmptyString(register.explanation)) return false;

  const americanEnglish = analysis.americanEnglish;
  if (!isPlainObject(americanEnglish)) return false;
  if (!WORD_AMERICAN_STATUSES.includes(americanEnglish.status)) return false;
  if (!isNonEmptyString(americanEnglish.explanation)) return false;
  if (!isNonEmptyStringArray(americanEnglish.evidence)) return false;

  // Synonyms may be empty (a word with no honest near-synonym), but what is listed must be real.
  if (!Array.isArray(analysis.synonyms) || !analysis.synonyms.every(isNonEmptyString)) return false;

  if (!Array.isArray(analysis.examples) || analysis.examples.length !== 2) return false;
  if (!analysis.examples.every(isNonEmptyString)) return false;

  const pronunciation = analysis.pronunciation;
  if (!isPlainObject(pronunciation)) return false;
  if (!isNonEmptyString(pronunciation.slowIpa)) return false;
  if (!isNonEmptyString(pronunciation.fastIpa)) return false;
  if (!isNonEmptyString(pronunciation.notes)) return false;

  if (!isNonEmptyString(analysis.usageNotes)) return false;
  if (!isNonEmptyString(analysis.memoryHook)) return false;
  return true;
}
