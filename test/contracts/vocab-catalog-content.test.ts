import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { VOCAB_THEMES } from '../../services/vocabCatalog.ts';
import { hasCompleteSentenceAnalysis } from '../../server/src/sentence-analysis.ts';

// The shipped Word Topics catalog: every word opens in the sentence lesson, so every word's analysis must be one
// the server takes on its progress record (a refused record never syncs), stamped with its version.

test('every shipped word carries a complete sentence-lesson analysis the server accepts, with its version', () => {
  const words = VOCAB_THEMES.flatMap(theme => theme.words);
  assert.ok(words.length > 0);
  for (const word of words) {
    assert.ok(hasCompleteSentenceAnalysis(word.analysis), `${word.id}: analysis incomplete`);
    assert.equal(word.ipa, word.analysis.pronunciation?.fastIpa, `${word.id}: ipa is not the analysis fastIpa`);
    assert.equal(word.analysis.terms[0]?.term.toLowerCase(), word.word.toLowerCase(), `${word.id}: first term is not the word`);
    const rev = createHash('sha256').update(JSON.stringify(word.analysis)).digest('hex').slice(0, 12);
    assert.equal(word.analysisRev, rev, `${word.id}: analysisRev is stale`);
  }
});
