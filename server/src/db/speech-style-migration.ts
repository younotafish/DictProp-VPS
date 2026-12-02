import { db, writeTransaction } from './connection.js';
import { writeItem, type ItemRow } from './items.js';

// The one-time move of saved sentences from the Clear speech style to Natural, the default the Natural voice brought
// (services/ttsSettings.ts). A sentence remembers the voice it was last heard or chosen in, and before Natural every
// sentence heard in the then-default Clear remembered Clear, so the owner asked for every Clear sentence to become
// Natural, once. Casual and unset are left alone: unset follows the device's style, whose default is now Natural.
//
// It runs once at startup (index.ts). The marker in sync_meta is checked and written in the same transaction as the
// item writes, so the move is all or nothing: a crash leaves no marker and the next start does it again from scratch,
// and once the marker is there nothing runs again, so a Clear chosen after the move sticks.
export const NATURAL_SPEECH_STYLE_MIGRATION = 'speech_style_clear_to_natural_v1';

const stmts = {
  marker: db.prepare(`SELECT value FROM sync_meta WHERE key = ?`).pluck(),
  setMarker: db.prepare(`INSERT INTO sync_meta (key, value) VALUES (?, ?)`),
  // Live sentences only: a tombstone stays as it was deleted. Rows from before accounts have no user to write as.
  clearSentences: db.prepare(`SELECT * FROM items
    WHERE type = 'sentence' AND is_deleted = 0 AND user_id IS NOT NULL
      AND json_extract(data, '$.preferredSpeechStyle') = 'clear'`),
};

export interface SpeechStyleMigrationResult {
  /** False when the marker says it already ran, so nothing was read or written. */
  ran: boolean;
  /** The sentences moved to Natural. */
  migrated: number;
}

/**
 * Move every live sentence whose remembered speech style is Clear to Natural, unless the marker says that was done.
 * Each goes through writeItem, the write a client's push takes, with a newer updatedAt and its own revision as base, so
 * it takes a new revision and every device pulls it in the next delta; an older copy a device pushes afterwards is stale
 * and loses to it.
 */
export const migrateClearSpeechStyleToNatural = writeTransaction((now: number = Date.now()): SpeechStyleMigrationResult => {
  if (stmts.marker.get(NATURAL_SPEECH_STYLE_MIGRATION) !== undefined) return { ran: false, migrated: 0 };
  let migrated = 0;
  for (const row of stmts.clearSentences.all() as ItemRow[]) {
    const data = JSON.parse(row.data) as Record<string, unknown>;
    writeItem({
      type: row.type,
      data: { ...data, preferredSpeechStyle: 'natural' },
      srs: JSON.parse(row.srs) as object,
      savedAt: row.saved_at,
      updatedAt: Math.max(now, (row.updated_at ?? 0) + 1),
      serverRevision: row.revision,
      isArchived: row.is_archived === 1,
    }, row.user_id as string, {});
    migrated++;
  }
  stmts.setMarker.run(NATURAL_SPEECH_STYLE_MIGRATION, now);
  return { ran: true, migrated };
});
