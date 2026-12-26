// SQLite storage for accounts and characters. Uses Node's built-in node:sqlite (no native deps).
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

export class Store {
  constructor(dbPath = join(process.cwd(), 'data', 'emberglen.db')) {
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        salt TEXT NOT NULL,
        hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS characters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL UNIQUE,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY(account_id) REFERENCES accounts(id)
      );
    `);
  }

  createAccount(username, password) {
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    try {
      const res = this.db.prepare('INSERT INTO accounts (username, salt, hash, created_at) VALUES (?, ?, ?, ?)')
        .run(username, salt, hash, Date.now());
      return { ok: true, accountId: Number(res.lastInsertRowid) };
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) return { ok: false, error: 'That username is already taken.' };
      throw e;
    }
  }

  verifyAccount(username, password) {
    const row = this.db.prepare('SELECT * FROM accounts WHERE username = ?').get(username);
    if (!row) return null;
    const hash = scryptSync(password, row.salt, 64);
    const stored = Buffer.from(row.hash, 'hex');
    if (hash.length !== stored.length || !timingSafeEqual(hash, stored)) return null;
    return { accountId: row.id, username: row.username };
  }

  getCharacter(accountId) {
    const row = this.db.prepare('SELECT data FROM characters WHERE account_id = ?').get(accountId);
    return row ? JSON.parse(row.data) : null;
  }

  characterNameTaken(name, exceptAccountId = -1) {
    const row = this.db.prepare('SELECT account_id FROM characters WHERE name = ?').get(name);
    return !!row && row.account_id !== exceptAccountId;
  }

  saveCharacter(accountId, data) {
    this.db.prepare(`
      INSERT INTO characters (account_id, name, data, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(account_id) DO UPDATE SET name = excluded.name, data = excluded.data, updated_at = excluded.updated_at
    `).run(accountId, data.name, JSON.stringify(data), Date.now());
  }

  close() {
    this.db.close();
  }
}
