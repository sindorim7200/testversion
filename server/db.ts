import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Entry, Store } from '../core/service.ts';
import { initialState, type State } from '../core/state.ts';

/** SQLite 파일에 기록을 쌓는다. 기록은 더하기만 하고, 고치거나 지우는 것은 DB가 막는다. */
export function sqliteStore(file: string): Store & { close(): void } {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS seed (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      actor TEXT NOT NULL,
      type TEXT NOT NULL,
      action TEXT NOT NULL,
      rule_version INTEGER NOT NULL,
      classification TEXT,
      review_seconds INTEGER
    );
    CREATE TABLE IF NOT EXISTS event_quotes (
      seq INTEGER NOT NULL REFERENCES events (seq),
      quote_id TEXT NOT NULL,
      PRIMARY KEY (seq, quote_id)
    );
    CREATE INDEX IF NOT EXISTS event_quotes_by_quote ON event_quotes (quote_id);
    CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, '기록은 고칠 수 없습니다'); END;
    CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, '기록은 지울 수 없습니다'); END;
  `);
  // 시작 데이터도 함께 보관해, 나중에 코드의 시연 데이터가 바뀌어도 기존 기록이 맞게 이어진다.
  db.prepare('INSERT OR IGNORE INTO seed (id, state) VALUES (1, ?)').run(JSON.stringify(initialState));
  const seed = JSON.parse(db.prepare('SELECT state FROM seed').get()!.state as string) as State;

  return {
    seed: () => seed,
    entries() {
      const quotes = new Map<number, string[]>();
      for (const row of db.prepare('SELECT seq, quote_id FROM event_quotes').all()) {
        const seq = row.seq as number;
        quotes.set(seq, [...(quotes.get(seq) ?? []), row.quote_id as string]);
      }
      return db.prepare('SELECT * FROM events ORDER BY seq').all().map((row): Entry => ({
        seq: row.seq as number,
        at: row.at as string,
        actor: row.actor as string,
        action: JSON.parse(row.action as string),
        quotes: quotes.get(row.seq as number) ?? [],
        version: row.rule_version as number,
        before: row.classification ? JSON.parse(row.classification as string) : undefined,
        seconds: (row.review_seconds as number | null) ?? undefined,
      }));
    },
    append(entry) {
      const { lastInsertRowid } = db.prepare(
        'INSERT INTO events (at, actor, type, action, rule_version, classification, review_seconds) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(
        entry.at, entry.actor, entry.action.type, JSON.stringify(entry.action), entry.version,
        entry.before ? JSON.stringify(entry.before) : null, entry.seconds ?? null,
      );
      const seq = Number(lastInsertRowid);
      const link = db.prepare('INSERT INTO event_quotes (seq, quote_id) VALUES (?, ?)');
      for (const id of entry.quotes) link.run(seq, id);
      return seq;
    },
    atomic(work) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = work();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close(),
  };
}
