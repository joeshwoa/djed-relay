import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
export function open(name: string) {
  const dir = process.env.RELAY_DIR || ".data";
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(dir + "/" + name + ".db");
  db.exec(
    "PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS states(id TEXT PRIMARY KEY, body TEXT NOT NULL)",
  );
  return {
    read<T>(id: string): T | undefined {
      const row = db.prepare("SELECT body FROM states WHERE id=?").get(id);
      return row ? JSON.parse(String(row.body)) : undefined;
    },
    write(id: string, s: unknown) {
      db.prepare("INSERT OR REPLACE INTO states VALUES(?,?)").run(
        id,
        JSON.stringify(s),
      );
    },
    remove(id: string) {
      db.prepare("DELETE FROM states WHERE id=?").run(id);
    },
  };
}
