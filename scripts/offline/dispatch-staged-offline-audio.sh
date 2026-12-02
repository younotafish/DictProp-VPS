#!/usr/bin/env bash
# Publishes locally generated audio clips to production in waves of BATCH_SIZE. A manual tool that runs beside the
# generator, so it waits for clips without a deadline. The cycle runs it for the Natural voice (stage_natural_voice).
#
# OFFLINE_AUDIO_KIND says whose clips they are: real-life (the default: the Real Life catalog's Qwen3 clips, counted
# from the catalog) or natural (the Natural speech style's mimo-natural-v1 clips of saved sentences, whose total the
# generator gives in OFFLINE_AUDIO_EXPECTED_COUNT). Each kind has its own release prefix and wave state; both import
# with audio-import, which takes any voice in OFFLINE_TTS_VOICES (server/src/tts/cache.ts).

set -euo pipefail

AUDIO_KIND="${OFFLINE_AUDIO_KIND:-real-life}"
case "$AUDIO_KIND" in
  real-life)
    DEFAULT_SOURCE_ROOT=data/offline-backfill/real-life-qwen3-audio
    DEFAULT_STATE_ROOT=/tmp/dictprop-staged-offline-audio-v1
    RELEASE_PREFIX=real-life-audio
    RELEASE_TITLE='Temporary encrypted Real Life audio'
    RELEASE_NOTES='Locally generated, aligned, and quality-gated Qwen3-TTS audio; removed after verified import.' ;;
  natural)
    DEFAULT_SOURCE_ROOT=data/offline-backfill/natural-voice
    DEFAULT_STATE_ROOT=/tmp/dictprop-staged-natural-audio-v1
    RELEASE_PREFIX=natural-audio
    RELEASE_TITLE='Temporary encrypted Natural voice audio'
    RELEASE_NOTES='Locally generated, aligned, and verified Natural voice (mimo-natural-v1) audio; removed after verified import.' ;;
  *)
    echo "OFFLINE_AUDIO_KIND must be real-life or natural" >&2
    exit 1 ;;
esac

SOURCE_ROOT="${1:-$DEFAULT_SOURCE_ROOT}"
BATCH_SIZE="${2:-50}"
REQUIRED_DEPLOY_SHA="${3:-$(git rev-parse HEAD)}"
STATE_ROOT="${OFFLINE_AUDIO_WAVE_STATE_ROOT:-$DEFAULT_STATE_ROOT}"
COOLDOWN_SECONDS="${OFFLINE_AUDIO_WAVE_COOLDOWN_SECONDS:-30}"
CATALOG_PATH="${OFFLINE_AUDIO_CATALOG:-content/real-life-catalog.json}"

OFFLINE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$OFFLINE_DIR/wave-dispatch.sh"

manifest_count() {
  if [ "$#" -eq 0 ]; then printf '0\n'; return; fi
  "$NODE_BIN" -e 'const fs=require("fs"); const keys=new Set(); for (const p of process.argv.slice(1)) for (const e of JSON.parse(fs.readFileSync(p,"utf8")).entries) keys.add(e.key); console.log(keys.size)' "$@"
}

if ! [[ "$BATCH_SIZE" =~ ^[0-9]+$ ]] || [ "$BATCH_SIZE" -lt 1 ]; then
  echo "Audio batch size must be a positive integer" >&2
  exit 1
fi
require_positive_integer RELEASE_CREATE_ATTEMPTS "$RELEASE_CREATE_ATTEMPTS"
require_bridge_key
if [ -n "${OFFLINE_AUDIO_EXPECTED_COUNT:-}" ]; then
  EXPECTED_COUNT="$OFFLINE_AUDIO_EXPECTED_COUNT"
  require_positive_integer OFFLINE_AUDIO_EXPECTED_COUNT "$EXPECTED_COUNT"
elif [ "$AUDIO_KIND" = natural ]; then
  echo "Natural voice audio needs OFFLINE_AUDIO_EXPECTED_COUNT, the number of clips the generator will publish" >&2
  exit 1
else
  if [ ! -s "$CATALOG_PATH" ]; then
    echo "Real Life catalog is missing: $CATALOG_PATH" >&2
    exit 1
  fi
  EXPECTED_COUNT="$("$NODE_BIN" -e 'const fs=require("fs"); const c=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const s=new Set(c.collections.flatMap(x=>x.sections.flatMap(y=>y.sentences.map(z=>z.text.trim())))); console.log(s.size*2)' "$CATALOG_PATH")"
fi
load_published_waves

while :; do
  PUBLISHED_COUNT="$(manifest_count ${PUBLISHED_MANIFESTS[@]+"${PUBLISHED_MANIFESTS[@]}"})"
  if [ "$PUBLISHED_COUNT" -ge "$EXPECTED_COUNT" ]; then
    printf '%s\n' "$PUBLISHED_COUNT" > "$STATE_ROOT/complete"
    log "all $PUBLISHED_COUNT/$EXPECTED_COUNT local audio clips are published"
    break
  fi
  if [ ! -s "$SOURCE_ROOT/manifest.json" ]; then
    log "waiting for the first generated audio manifest"
    sleep 30
    continue
  fi
  AVAILABLE_COUNT="$("$NODE_BIN" -e 'const fs=require("fs"); console.log(JSON.parse(fs.readFileSync(process.argv[1],"utf8")).entries.length)' "$SOURCE_ROOT/manifest.json")"
  READY_COUNT=$((AVAILABLE_COUNT - PUBLISHED_COUNT))
  if [ "$READY_COUNT" -lt "$BATCH_SIZE" ] && [ "$AVAILABLE_COUNT" -lt "$EXPECTED_COUNT" ]; then
    log "$READY_COUNT unpublished audio clips ready; waiting for batch size $BATCH_SIZE"
    sleep 30
    continue
  fi

  open_next_wave
  WAVE_COUNT="$(prepare_wave scripts/offline/prepare-offline-audio-wave.mjs "$SOURCE_ROOT" "$WAVE_DIR" "$BATCH_SIZE")"
  if [ "$WAVE_COUNT" -eq 0 ]; then
    discard_wave
    log "no unpublished verified audio was found; retrying later"
    sleep 30
    continue
  fi

  name_wave_release "$RELEASE_PREFIX"
  # The archive is bound to this operation and release, so it decrypts for no other import.
  ARCHIVE="$WAVE_DIR/offline-audio.enc"
  seal_wave "$ARCHIVE" --purpose "import:audio-import:$RELEASE_TAG" manifest.json audio
  ensure_release "$RELEASE_TITLE $WAVE_NAME" "$RELEASE_NOTES"
  publish_wave "$ARCHIVE" offline-audio.enc audio-import
  cool_down_after_wave "$WAVE_COUNT clips"
done
