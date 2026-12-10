// A themed word's analysis in the sentence-lesson contract (the shape a Word Topics word carries since words open
// in the sentence lesson), taken from the catalog's "eye gunk". It passes isDetailedSentenceAnalysis.
import type { SentenceAnalysis } from '../../types.ts';

export const EYE_GUNK_ANALYSIS: SentenceAnalysis = {
  "translation": "眼屎；眼部分泌物",
  "americanEnglish": {
    "status": "american",
    "explanation": "Yes — 'eye gunk' is a common, casual American way to name the crusty or sticky stuff in the corners of the eyes; Americans also say 'eye boogers' or 'sleep in your eyes', and doctors say 'eye discharge'.",
    "evidence": [
      "'Gunk' itself is chiefly American slang for any sticky, dirty buildup, as in 'gunk in the drain'.",
      "Parents, pediatric health sites and pet owners commonly write 'eye gunk' when describing morning crust or discharge.",
      "In a clinic the neutral term is 'eye discharge' (medical: 'mucopurulent discharge'), so 'eye gunk' is informal, not rude.",
      "British speakers more often say 'sleep' or 'eye bogeys'; 'gunk' sounds distinctly North American."
    ]
  },
  "terms": [
    {
      "term": "eye gunk",
      "chinese": "眼屎；眼部分泌物",
      "ipa": "/ˈaɪ ˌɡʌŋk/",
      "originalMeaning": "The sticky or dried mixture of mucus, oil and tears that collects in the corners of the eyes, especially after sleep or during an eye infection. Informal and mildly gross, but not vulgar.",
      "synonyms": [
        "eye boogers",
        "sleep",
        "eye crust",
        "eye discharge"
      ],
      "antonyms": [],
      "examples": [
        "The baby woke up with so much eye gunk that we called the pediatrician about pinkeye.",
        "Wipe the eye gunk off the dog's face with a warm, damp cloth."
      ],
      "historicalEvolution": "'Gunk' began as Gunk, the brand name of an American degreasing cleaner sold from the early 1930s. By the 1940s people used 'gunk' for any thick, messy residue, and 'eye gunk' applies that slang to eye discharge."
    },
    {
      "term": "sleep in your eyes",
      "chinese": "眼角的眼屎（睡醒后）",
      "ipa": "/ˈslip ɪn jɚ ˈaɪz/",
      "originalMeaning": "The dried crust found in the corners of the eyes on waking. Here 'sleep' is an uncountable noun meaning that crust, a gentle everyday euphemism.",
      "synonyms": [
        "eye gunk",
        "eye crust",
        "eye boogers"
      ],
      "antonyms": [],
      "examples": [
        "He still had sleep in his eyes when he answered the door.",
        "Rub the sleep out of your eyes and come eat breakfast."
      ],
      "historicalEvolution": "Using 'sleep' for the crust left by sleeping is an old English extension of the ordinary word, linking the residue to the rest that produced it. It survives mainly in the fixed phrases 'sleep in your eyes' and 'rub the sleep from your eyes'."
    },
    {
      "term": "eye boogers",
      "chinese": "眼屎（口语、儿童用语）",
      "ipa": "/ˈaɪ ˌbʊɡɚz/",
      "originalMeaning": "Bits of dried discharge in the corners of the eyes. A childish but widely used American informal term, modeled on 'booger' for dried nasal mucus.",
      "synonyms": [
        "eye gunk",
        "sleep",
        "eye crust"
      ],
      "antonyms": [],
      "examples": [
        "Mom, there's an eye booger on your face, right there.",
        "My cat gets dark eye boogers every morning, and the vet says that's normal."
      ],
      "historicalEvolution": "Formed in American English from 'booger', the 20th-century American word for dried nasal mucus. Extending it to the eyes is informal family talk that spread widely online and in parenting writing."
    }
  ],
  "pronunciation": {
    "slowIpa": "/ˈaɪ ˌɡʌŋk/",
    "fastIpa": "/ˈaɪɡʌŋk/",
    "carefulSpeakerGuide": "EYE gunk: two syllables, main stress on EYE, secondary stress on gunk. 'Gunk' has the short vowel ʌ as in 'cup', not the o of 'gong'; finish with a clear ŋk, closing at the back of the mouth and releasing a light k.",
    "fastSpeechFeatures": [
      "The diphthong in 'eye' glides straight into the g of 'gunk' with no glottal break.",
      "Before k, the n of 'gunk' becomes the velar nasal ŋ, so the word ends ŋk, not nk.",
      "Phrase-final k is often unreleased: 'eye gunk' ends with the tongue closed and little or no puff."
    ],
    "intonationAndChunking": "As a compound noun it takes front stress: EYE gunk ↘. In a sentence: 'He had EYE gunk ↘ / in the CORners.' In 'sleep in your EYES ↘' the stress moves to 'eyes'.",
    "keyDifference": "Say 'gunk' with the vowel of 'cup' and a final ŋk; many learners say 'gong-k' or drop the k, which makes it hard to recognize."
  },
  "grammar": {
    "structure": "Compound noun (noun + noun), usually uncountable",
    "points": [
      {
        "label": "Uncountable noun",
        "excerpt": "eye gunk",
        "explanation": "Normally uncountable: 'some eye gunk', 'a lot of eye gunk', never 'an eye gunk' or 'eye gunks'. To count, say 'a bit of eye gunk' or switch to the countable 'eye booger(s)'. The first noun 'eye' acts like an adjective and stays singular even when both eyes are meant."
      }
    ]
  },
  "imagePrompt": "Photorealistic 16:9 close-up of a sleepy young man in a bright bathroom in the morning, leaning toward the mirror and gently wiping the inner corner of one eye with a fingertip, soft natural window light, shallow depth of field, tousled hair, realistic skin texture. No text, letters, captions, logos or watermarks; no illustration, animation or 3D render.",
  "naturalSpeechIpa": "/ˈaɪɡʌŋk/"
};
