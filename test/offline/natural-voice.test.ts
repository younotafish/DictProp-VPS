import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NATURAL_VOICE, chooseTake, hasHeteronym, ipaPhones, keepsWords, letterErrorRate, needsSpokenForm, phonemeErrorRate,
  recognizedPhones, timingsFromWhisper,
} from '../../scripts/offline/natural-voice.mjs';

// The Natural voice's take selection (scripts/offline/natural-voice.mjs): which takes are good enough to publish,
// which wins, and the checks behind that.

test('the Natural voice token is the one the server keys its clips by', () => {
  assert.equal(NATURAL_VOICE, 'mimo-natural-v1');
});

test('a sentence goes through the spoken-form rewrite only when it holds numbers, symbols or spoken abbreviations', () => {
  assert.equal(needsSpokenForm('In 1909, the writer debuted his play.'), true);
  assert.equal(needsSpokenForm('It lost like 40% of its value.'), true);
  assert.equal(needsSpokenForm('For St. Patrick\'s Day they served stew.'), true);
  assert.equal(needsSpokenForm('Critics treat Latin America as a U.S. sphere of influence.'), false);
  assert.equal(needsSpokenForm('Nothing to rewrite here.'), false);
});

test('a spoken form is kept only when it writes out the numbers and keeps every other word in order', () => {
  assert.equal(keepsWords(
    "In 1909, the writer met Dr. Smith on St. Mark's at 5 a.m. for $2,000.",
    "In nineteen-oh-nine, the writer met Doctor Smith on Saint Mark's at five A M for two thousand dollars.",
  ), true);
  // A paraphrase that drops a word, or a rewrite that leaves a digit, is refused: the sentence is spoken as written.
  assert.equal(keepsWords('We used to get up at 5 a.m. to milk the cows.', 'We got up at five A M to milk the cows.'), false);
  assert.equal(keepsWords('It cost $40.', 'It cost 40 dollars.'), false);
  assert.equal(keepsWords('It cost $40.', ''), false);
});

test("Whisper's spelling choices cost nothing, while a dropped or invented word does", () => {
  assert.equal(letterErrorRate("I'm lowkey hoping they don't ask", "I'm low-key hoping they don't ask."), 0);
  assert.equal(letterErrorRate('a four-day workweek', 'a four day work week'), 0);
  assert.equal(letterErrorRate("That larva is gonna turn into a butterfly.", 'That larva is going to turn into a butterfly.'), 0);
  assert.ok(letterErrorRate('The statute gives regulators broad discretion.', 'The statute gives regulators broad discretion. Thank you.') > 0.04);
  assert.ok(letterErrorRate('Heavy snow forced officials to close the road.', 'Hibby snow forced officials to close the road.') > 0.04);
});

test('phonemes are compared on sounds, not notation, so the right reading of a heteronym scores best', () => {
  // The analysis writes broad dictionary IPA; the recognizer writes espeak's. The same sounds fold to the same phones.
  assert.deepEqual(ipaPhones('/ˈrɛkərd/'), recognizedPhones('ɹ ɛ k ɚ d'));
  assert.deepEqual(ipaPhones('/ˈhɑrməni/'), recognizedPhones('h ɑːɹ m ə n i'));
  const expected = '/ʃil lid ðə ˈklinʌp kru/';
  const right = 'ʃ ɪ l iː d ð ə k l iː n ʌ p k ɹ uː';
  const wrong = 'ʃ ɪ l eɪ d ð ə k l iː n ʌ p k ɹ uː';
  assert.ok(phonemeErrorRate(expected, right) < phonemeErrorRate(expected, wrong));
});

test('a sentence with a heteronym is recognized, so it gets more takes', () => {
  assert.equal(hasHeteronym("She'll lead the cleanup crew."), true);
  assert.equal(hasHeteronym('I read that book last summer.'), true);
  assert.equal(hasHeteronym('We grabbed coffee on the way.'), false);
});

const take = (fields: Record<string, number>) => ({
  index: 0, durationSeconds: 3, speakerSimilarity: 0.95, letterErrorRate: 0, phonemeErrorRate: 0.1, ...fields,
});

test('the chosen take sounds like the reference voice, says every word, keeps a sane pace, and is closest to the IPA', () => {
  const { chosen, scored } = chooseTake([
    take({ index: 0, phonemeErrorRate: 0.02, speakerSimilarity: 0.7 }), // another voice
    take({ index: 1, phonemeErrorRate: 0.03, letterErrorRate: 0.08 }), // a word missing or invented
    take({ index: 2, phonemeErrorRate: 0.01, durationSeconds: 20 }), // ten words in twenty seconds
    take({ index: 3, phonemeErrorRate: 0.12 }),
    take({ index: 4, phonemeErrorRate: 0.06 }),
  ], { words: 10 });
  assert.equal(chosen?.index, 4);
  assert.deepEqual(scored.map((entry: { problems: string[] }) => entry.problems), [['voice'], ['words'], ['pace'], [], []]);
});

test('no take is chosen when none is good enough, and a sentence without IPA is judged on its words', () => {
  assert.equal(chooseTake([take({ letterErrorRate: 0.2 }), take({ speakerSimilarity: 0.5 })], { words: 10 }).chosen, null);
  const { chosen } = chooseTake([
    take({ index: 0, phonemeErrorRate: NaN, letterErrorRate: 0.03 }),
    take({ index: 1, phonemeErrorRate: NaN, letterErrorRate: 0 }),
  ], { words: 10 });
  assert.equal(chosen?.index, 1);
});

test("Whisper's words become timings the importer accepts: in order, each with a span and text", () => {
  assert.deepEqual(timingsFromWhisper([
    { word: ' I', start: 0.03, end: 0.25 },
    { word: ' read', start: 0.25, end: 0.51 },
    { word: ' ', start: 0.51, end: 0.6 },
    { word: ' it', start: 0.4, end: 0.4 },
  ]), [
    { start: 0.03, end: 0.25, text: 'I' },
    { start: 0.25, end: 0.51, text: 'read' },
    { start: 0.46, end: 0.51, text: 'it' },
  ]);
});
