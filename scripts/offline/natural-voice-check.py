#!/usr/bin/env python3
"""The Natural voice's listening checks, run beside generate-natural-voice.mjs as one long-lived worker.

Reads JSON lines {"id", "path"} on stdin and answers each with {"id", "phones", "similarity"} (or {"id", "error"}):
  phones      the clip's phonemes from facebook/wav2vec2-lv-60-espeak-cv-ft (espeak IPA, space-separated), which the
              generator scores against the sentence's General American IPA, so the take that says each word (and
              each heteronym) the standard way is kept;
  similarity  cosine similarity of the clip's speaker embedding (microsoft/wavlm-base-plus-sv) to the reference
              voice, so a take that drifted to another voice is passed over.
The first line it prints is {"ready": true}. Runs on the local-vlm runtime (torch + transformers).
Usage: natural-voice-check.py <reference-clip> [ffmpeg]
"""
import json
import subprocess
import sys

import numpy as np
import torch
from huggingface_hub import hf_hub_download
from transformers import AutoFeatureExtractor, Wav2Vec2FeatureExtractor, Wav2Vec2ForCTC, WavLMForXVector

PHONEME_MODEL = 'facebook/wav2vec2-lv-60-espeak-cv-ft'
SPEAKER_MODEL = 'microsoft/wavlm-base-plus-sv'


def main():
    reference = sys.argv[1]
    ffmpeg = sys.argv[2] if len(sys.argv) > 2 else 'ffmpeg'
    torch.set_num_threads(4)
    phoneme_features = Wav2Vec2FeatureExtractor.from_pretrained(PHONEME_MODEL)
    phoneme_model = Wav2Vec2ForCTC.from_pretrained(PHONEME_MODEL).eval()
    # The tokenizer class wants the phonemizer package only to encode text; decoding needs just the vocabulary.
    with open(hf_hub_download(PHONEME_MODEL, 'vocab.json'), encoding='utf-8') as handle:
        vocabulary = {index: token for token, index in json.load(handle).items()}
    speaker_features = AutoFeatureExtractor.from_pretrained(SPEAKER_MODEL)
    speaker_model = WavLMForXVector.from_pretrained(SPEAKER_MODEL).eval()
    skipped = {'<pad>', '<s>', '</s>', '<unk>'}

    def samples(path):
        raw = subprocess.run([ffmpeg, '-nostdin', '-loglevel', 'error', '-i', path, '-ar', '16000', '-ac', '1',
                              '-f', 'f32le', 'pipe:1'], capture_output=True, check=True, timeout=60).stdout
        audio = np.frombuffer(raw, dtype=np.float32)
        if audio.size < 1600:
            raise ValueError('clip is too short to check')
        return audio

    def phones(audio):
        with torch.no_grad():
            logits = phoneme_model(phoneme_features(audio, sampling_rate=16000, return_tensors='pt').input_values).logits
        out, previous = [], None
        for index in torch.argmax(logits, -1)[0].tolist():
            token = vocabulary.get(index)
            if index != previous and token is not None and token not in skipped:
                out.append(token)
            previous = index
        return ' '.join(out)

    def embedding(audio):
        with torch.no_grad():
            vector = speaker_model(**speaker_features(audio, sampling_rate=16000, return_tensors='pt')).embeddings[0]
        return torch.nn.functional.normalize(vector, dim=-1).numpy()

    reference_embedding = embedding(samples(reference))
    print(json.dumps({'ready': True}), flush=True)
    for line in sys.stdin:
        if not line.strip():
            continue
        request = json.loads(line)
        try:
            audio = samples(request['path'])
            answer = {'id': request['id'], 'phones': phones(audio),
                      'similarity': round(float(reference_embedding @ embedding(audio)), 4)}
        except Exception as error:  # noqa: BLE001 - every failure is reported for its own clip
            answer = {'id': request['id'], 'error': str(error)[:300]}
        print(json.dumps(answer, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
