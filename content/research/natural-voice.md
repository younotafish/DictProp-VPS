# The Natural voice

Studied on 2026-12-02. The owner found MiMo's stock Clear voice (`Mia`) sometimes mispronounces words, and preferred
the voice-design model the Casual style uses, but untuned. Natural is that model tuned for standard, natural General
American speech that fits each line. Its clips are made on the Mac by `scripts/offline/generate-natural-voice.mjs` and
imported under the cache voice `mimo-natural-v1`.

## What the API allows

DeepInfra's `MiMo-V2.5-tts-voicedesign` takes only `text` and a natural-language `voice` description. Xiaomi's guide
recommends a "director mode" description: Character, Scene, Guidance. `MiMo-V2.5-tts-voiceclone` (a fixed reference
voice plus an `instruct`) would keep the voice identical across sentences, but it answered HTTP 500 to every request
on the day, so it can't carry a backfill.

## Measurements

Whisper large-v3-turbo transcribed every take. Words were compared after numbers were written out, and as letters
only, so Whisper's spelling (`50` vs `fifty`, `work week`) doesn't count. A wav2vec2 phoneme recognizer
(`facebook/wav2vec2-lv-60-espeak-cv-ft`) judged heteronyms, which Whisper writes the same either way.

40 of the owner's own sentences, chosen for heteronyms, numbers, abbreviations and names (word error rate):

| Recipe | Errors |
| --- | ---: |
| Clear (`Mia`), text as written | 3.6% |
| Voice design, director description, text as written | 1.7–2.4% |
| Clear, numbers written out | 1.3% |
| Voice design, director description, numbers written out, one take | 0.9–2.3% |
| Same, best of three takes (the shipped rule) | 0.9%, all Whisper spelling or Hungarian names |

12 heteronym sentences (22 readings, e.g. "I'd read it again", "She'll lead … the old lead pipes"):

| Recipe | Correct |
| --- | ---: |
| Clear | 91% (2 runs) |
| Voice design, no hints | 84% (4 runs) |
| Voice design, heteronym IPA in the description | 89% (6 runs) |
| Voice design, take closest to the analysis IPA | 12/12 sentences of 12 takes; 21/22 readings of 3 |

## Findings behind the recipe

- **Per-sentence context in the description backfires.** The Scene (from the analysis's image prompt and translation)
  or the full stress guide made the model speak invented words after the line, or repeat it (word error rates over
  100%). Pronunciation hints in the description also made the voice drift (speaker similarity down to 0.66). So the
  description is the same for every sentence.
- **Digits are misread by both models**: "the 1950s" as "1952nds", 1794 digit by digit. DeepSeek writes numbers,
  symbols and spoken abbreviations out as an American says them; a rewrite that changes any other word is refused.
- **Every take can slip**: a stray "Thank you." at the end, "Heavy" heard as "Hibby", "lead" as "laid". Several takes
  are made and checked, which costs nothing (synthesis is free) and fixes nearly all of it.
- **The analysis IPA is the reference for "standard"**: each saved sentence's analysis holds its natural General
  American IPA. The take whose recognized phonemes are closest to it says each word, heteronyms included, the
  standard way.

## The rule

Three takes (five when the sentence has a heteronym and an IPA). A take must sound like the reference voice
(WavLM similarity at least 0.88; same-voice takes average 0.95), say every word (letter error rate at most 4%), and
keep 80–260 words a minute. Of those, the one with the lowest phoneme error plus letter error wins. If none passes,
three more are made; if still none, the sentence gets no Natural clip and keeps playing Clear.

## Not verified

The ranking is automatic. Whether listeners prefer Natural to Clear, and whether the voice sounds the same across
thousands of sentences, needs listening. A different description, reference voice or rule needs a new voice token
(`mimo-natural-v2`), since cached clips never change.
