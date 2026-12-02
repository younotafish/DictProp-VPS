// The Natural speech style's recipe and its take selection, kept free of I/O so tests pin them. A Natural clip is the
// MiMo voice-design model speaking the sentence in a fixed, director-style voice description; several takes are made
// and the one kept is the one a listener would choose: the same voice as the reference, every word said (Whisper
// hears exactly the sentence), and its phonemes closest to the sentence's General American IPA from its analysis
// (which picks the right heteronym, "lead" /lid/ vs /lɛd/, where the description alone gets it wrong about one take
// in six). tmp/learning-loop is not involved; the study behind these choices is content/research/natural-voice.md.

/** The cache voice token: the server keys Natural clips by it (OFFLINE_TTS_VOICES in server/src/tts/cache.ts). */
export const NATURAL_VOICE = 'mimo-natural-v1';
export const VOICE_DESIGN_URL = 'https://api.deepinfra.com/v1/inference/XiaomiMiMo/MiMo-V2.5-tts-voicedesign';
export const WHISPER_URL = 'https://api.deepinfra.com/v1/inference/openai/whisper-large-v3-turbo';
export const CHAT_URL = 'https://api.deepinfra.com/v1/openai/chat/completions';
export const SPOKEN_FORM_MODEL = 'deepseek-ai/DeepSeek-V4-Flash';

// Director mode (character, then guidance), the model's documented way to describe a voice. Per-sentence scene or
// pronunciation notes in the description made it invent speech after the line, or drift to another voice, so the
// description is the same for every sentence and per-sentence accuracy comes from choosing among takes.
export const VOICE_DESCRIPTION = [
  'Character: A woman in her early thirties from the American Midwest, a native speaker of standard General ' +
    'American English. Educated, warm and easygoing; she talks the way a thoughtful person talks to a friend, ' +
    'not like a news anchor, an audiobook narrator or a voice actor.',
  'Guidance: Natural, conversational American delivery at an unhurried everyday pace, with a steady, ' +
    'consistent voice. Pronounce every word accurately in standard General American: correct word stress, a ' +
    'flapped t where Americans flap it, natural weak forms of unstressed function words and smooth linking ' +
    'between words, but never mumble, swallow or drop a word. Say numbers, dates, abbreviations and symbols the ' +
    'way an American says them aloud. Stress the words that carry the meaning and let the intonation follow ' +
    'the meaning of the sentence. Speak exactly the words of the text, nothing added and nothing skipped.',
].join('\n');

// Both MiMo models misread digits ("the 1950s" as "1952nds", 1794 digit by digit), so the model is given the
// sentence with its numbers, symbols and spoken abbreviations written out as an American says them; the clip is
// still keyed by the sentence as written.
export const SPOKEN_FORM_SYSTEM =
  'Rewrite one English sentence so a text-to-speech engine reads it exactly as a native General American ' +
  'speaker would say it aloud in its context. Change ONLY these, writing them out as words the way they are ' +
  'said here: numerals, years, decades, dates, times, money, percentages, fractions, ordinals, scores, ' +
  'measurements and their units, phone and emergency numbers, symbols (&, %, $, /, +, °, #), abbreviations that ' +
  'are said as full words (Dr. -> Doctor, St. -> Saint or Street by context, Mt. -> Mount, vs. -> versus, ' +
  'e.g. -> for example, i.e. -> that is, etc. -> et cetera, a.m. -> A M), and highway numbers the way ' +
  'Americans say them (the 405 -> the four-oh-five, I-95 -> I ninety-five). Examples: 1950s -> nineteen-fifties; ' +
  'in 2000 -> in two thousand; 1794 -> seventeen ninety-four; 2009 -> two thousand nine; $2,000 -> two thousand ' +
  'dollars; 2.3 million -> two point three million; 40% -> forty percent; 9:30 -> nine thirty; 911 -> ' +
  'nine-one-one; 5 a.m. -> five A M; 20-year -> twenty-year. Keep initialisms that are spelled letter by letter ' +
  '(MRI, FBI, U.S., CEO) and every other word, punctuation mark and capital letter EXACTLY as given. If nothing ' +
  'needs changing, return the sentence unchanged. Respond with JSON {"spoken": "..."} only.';

const SPOKEN_ABBREVIATIONS = /\b(?:Dr|St|Mt|vs|etc|e\.g|i\.e|a\.m|p\.m|Jr|Sr|Mr|Mrs|Ms|No)\./;
/** Whether the sentence holds anything the spoken-form rewrite would change. */
export const needsSpokenForm = text => /\d|[&%$/+°#]/.test(text) || SPOKEN_ABBREVIATIONS.test(text);

const ABBREVIATION_WORDS = new Set(['dr', 'st', 'mt', 'vs', 'etc', 'mr', 'mrs', 'ms', 'jr', 'sr', 'no', 'e', 'g', 'i', 'a', 'm', 'p']);
const plainWords = text => (text.replace(/’/g, "'").match(/[A-Za-z][A-Za-z'-]*/g) ?? []).map(word => word.toLowerCase());

/**
 * Whether `spoken` is a faithful rewrite of `original`: no digits are left, and every plain word of the original (one
 * with no digit beside it and not a spoken abbreviation) appears in it, in order. A rewrite that paraphrases or drops
 * a word fails, and the sentence is then spoken as written.
 */
export function keepsWords(original, spoken) {
  if (typeof spoken !== 'string' || !spoken.trim() || /\d/.test(spoken)) return false;
  const tokens = original.replace(/’/g, "'").split(/\s+/);
  const required = [];
  for (const token of tokens) {
    if (/\d/.test(token) || /[A-Za-z]\.[A-Za-z]?\.?$/.test(token) && /\./.test(token.replace(/[.,!?;:]+$/, '').slice(1))) continue;
    for (const word of plainWords(token)) if (!ABBREVIATION_WORDS.has(word) || token.length > word.length + 2) required.push(word);
  }
  const said = plainWords(spoken);
  let at = 0;
  for (const word of required) {
    while (at < said.length && said[at] !== word) at++;
    if (at === said.length) return false;
    at++;
  }
  return true;
}

// Whisper writes some informal forms out in full ("gonna" as "going to"), so both sides are compared in the full form.
const INFORMAL = [
  [/\bgonna\b/g, 'going to'], [/\bwanna\b/g, 'want to'], [/\bgotta\b/g, 'got to'], [/\bkinda\b/g, 'kind of'],
  [/\bsorta\b/g, 'sort of'], [/\blemme\b/g, 'let me'], [/\bgimme\b/g, 'give me'], [/\bdunno\b/g, "don't know"],
  [/\boutta\b/g, 'out of'], [/\blotta\b/g, 'lot of'], [/\bhafta\b/g, 'have to'], [/\bok\b/g, 'okay'],
];

/** Letters and digits only, lowercased: word boundaries, hyphens and punctuation don't count ("low-key" = "lowkey"). */
const letterString = text => INFORMAL.reduce((value, [pattern, full]) => value.replace(pattern, full),
  text.toLowerCase().replace(/’/g, "'")).replace(/&/g, 'and').replace(/%/g, 'percent').replace(/[^a-z0-9]+/g, '');

function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[right.length];
}

/**
 * How far what Whisper heard is from what was meant, per letter: 0 when every word was said. Both sides are the
 * spoken form (numbers in words), compared as letters only, so Whisper's spelling choices ("work week", "low-key")
 * cost nothing while a dropped, swapped or invented word does.
 */
export function letterErrorRate(spoken, heard) {
  const expected = letterString(spoken);
  return editDistance(expected, letterString(heard)) / Math.max(1, expected.length);
}

// Phonemes: the analysis IPA is broad dictionary notation (r, ɜr, ər), the recognizer's is espeak's (ɹ, ɜː, ɚ, ɐ,
// ᵻ, flaps). Both are folded onto one coarse set so a take is scored on the sounds a listener hears, not notation.
const DIGRAPHS = ['tʃ', 'dʒ', 'aɪ', 'aʊ', 'eɪ', 'oʊ', 'ɔɪ'];
const FOLD = {
  r: 'ɹ', g: 'ɡ', ɾ: 't', ʔ: 't', ɐ: 'ə', ʌ: 'ə', ᵻ: 'ɪ', ɒ: 'ɑ', ɜ: 'ɝ', o: 'oʊ', e: 'eɪ', 'n̩': 'n', 'l̩': 'l', i: 'i', ɨ: 'ɪ',
};
const fold = phone => FOLD[phone] ?? phone;

/** The analysis's General American IPA (e.g. naturalSpeechIpa) as coarse phones. */
export function ipaPhones(ipa) {
  let text = String(ipa ?? '').normalize('NFC').replace(/^[/[\s]+|[/\]\s]+$/g, '');
  text = text.replace(/[ˈˌ.‿\-—–,;:!?"“”()|↗↘ː]/g, ' ').replace(/ɜr|ɝr/g, 'ɝ').replace(/ər|ɚr/g, 'ɚ');
  const phones = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    for (let at = 0; at < word.length;) {
      const digraph = DIGRAPHS.find(candidate => word.startsWith(candidate, at));
      if (digraph) { phones.push(digraph); at += digraph.length; continue; }
      const next = word.codePointAt(at);
      const char = String.fromCodePoint(next);
      // A combining mark belongs to the phone before it (n̩).
      if (/\p{M}/u.test(char) && phones.length) phones[phones.length - 1] += char;
      else phones.push(char);
      at += char.length;
    }
  }
  return phones.map(fold).filter(Boolean);
}

/** The recognizer's space-separated espeak phones as coarse phones. */
export function recognizedPhones(phones) {
  const out = [];
  for (const raw of String(phones ?? '').split(/\s+/).filter(Boolean)) {
    const phone = raw.replace(/ː/g, '');
    if (/^(ɑ|ɔ|o|ɪ|ɛ|ʊ|aɪ)ɹ$/.test(phone)) out.push(fold(phone.slice(0, -1)), 'ɹ');
    else if (phone === 'əl') out.push('ə', 'l');
    else out.push(fold(phone));
  }
  return out.filter(Boolean);
}

/** Phoneme error rate of a take against the sentence's expected IPA. */
export function phonemeErrorRate(expectedIpa, recognized) {
  const expected = ipaPhones(expectedIpa);
  return editDistance(expected, recognizedPhones(recognized)) / Math.max(1, expected.length);
}

// The heteronyms a voice can say the wrong way while every word is still "right" to Whisper; a sentence with one gets
// more takes, since only the phoneme check can tell its readings apart.
const HETERONYMS = new Set(('read lead leads live lives wind winds tear tears close closes record records present ' +
  'presents object objects minute bass bow bows desert deserts wound row rows polish separate estimate estimates ' +
  'moderate graduate graduates attribute attributes contract contracts produce permit permits progress subject ' +
  'subjects suspect suspects rebel rebels increase increases content conduct project projects refuse resume ' +
  'address addresses perfect invalid entrance console invite invites dove does sow used use excuse house close ' +
  'abuse alternate associate advocate convict convicts digest discount insert insult intimate lives moped number ' +
  'putting recount refund reject sewer tarry wind').split(/\s+/));
export const hasHeteronym = text => plainWords(text).some(word => HETERONYMS.has(word));

/** Below this similarity to the reference voice a take sounds like another speaker (same-speaker takes score ~0.95). */
export const MIN_SPEAKER_SIMILARITY = 0.88;
/** Above this letter error rate a take said something other than the sentence (a dropped or invented word). */
export const MAX_LETTER_ERROR_RATE = 0.04;
/** Speaking rates outside this band (words per minute) are a stall or a rush, whatever the transcript says. */
export const SPEAKING_RATE = { min: 80, max: 260 };

/**
 * Scores the takes of one sentence and picks one, or null when none is good enough to publish (the sentence then
 * keeps playing its Clear clip). A take must sound like the reference voice, say every word, and keep a sane pace;
 * of those, the one closest to the expected IPA (or, with no IPA, to the words) wins.
 */
export function chooseTake(takes, { words }) {
  const scored = takes.map(take => {
    const minutes = take.durationSeconds / 60;
    const rate = minutes > 0 ? words / minutes : 0;
    const problems = [];
    if (!(take.speakerSimilarity >= MIN_SPEAKER_SIMILARITY)) problems.push('voice');
    if (!(take.letterErrorRate <= MAX_LETTER_ERROR_RATE)) problems.push('words');
    if (rate < SPEAKING_RATE.min || rate > SPEAKING_RATE.max) problems.push('pace');
    const score = (Number.isFinite(take.phonemeErrorRate) ? take.phonemeErrorRate : 0) + take.letterErrorRate;
    return { ...take, rate: Math.round(rate), problems, score };
  });
  const eligible = scored.filter(take => take.problems.length === 0).sort((a, b) => a.score - b.score);
  return { chosen: eligible[0] ?? null, scored };
}

/** Whisper's words as the server's word timings: in order, each with a positive span and some text. */
export function timingsFromWhisper(words) {
  const timings = [];
  let previousEnd = 0;
  for (const word of Array.isArray(words) ? words : []) {
    const text = String(word?.word ?? '').trim();
    let start = Number(word?.start);
    let end = Number(word?.end);
    if (!text || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    start = Math.max(start, previousEnd - 0.05, 0);
    if (end <= start) end = start + 0.05;
    timings.push({ start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000, text });
    previousEnd = end;
  }
  return timings;
}
