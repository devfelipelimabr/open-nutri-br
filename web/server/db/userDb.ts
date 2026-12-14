import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { migrate, type SqlDatabase, type SqlParam } from '../shared';

/**
 * Adapta o better-sqlite3 (síncrono) à interface assíncrona que os
 * repositórios do app usam — os mesmos arquivos rodam no celular (expo-sqlite)
 * e aqui no servidor.
 */
export function adapt(db: Database.Database): SqlDatabase {
  const cache = new Map<string, Database.Statement>();
  const prepare = (sql: string) => {
    let statement = cache.get(sql);
    if (!statement) {
      statement = db.prepare(sql);
      if (cache.size > 500) cache.clear();
      cache.set(sql, statement);
    }
    return statement;
  };

  return {
    async execAsync(sql: string) {
      db.exec(sql);
    },
    async runAsync(sql: string, params: SqlParam[] = []) {
      const result = prepare(sql).run(...params);
      return { lastInsertRowId: Number(result.lastInsertRowid), changes: result.changes };
    },
    async getAllAsync<T>(sql: string, params: SqlParam[] = []) {
      return prepare(sql).all(...params) as T[];
    },
    async getFirstAsync<T>(sql: string, params: SqlParam[] = []) {
      return (prepare(sql).get(...params) as T | undefined) ?? null;
    },
  };
}

interface OpenUserDb {
  raw: Database.Database;
  sql: SqlDatabase;
  /** Fila de operações: uma por vez em cada banco (transações não se misturam). */
  queue: Promise<unknown>;
  lastUsed: number;
}

const MAX_OPEN = 64;

/**
 * Um arquivo SQLite por profissional, com o mesmo esquema do app. Os dados de
 * um nutricionista nunca dividem tabela com os de outro, excluir a conta é
 * apagar um arquivo, e o backup é idêntico ao do celular.
 */
export class UserDatabases {
  private open = new Map<string, OpenUserDb>();

  constructor(private readonly dir: string) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fileOf(userId: string): string {
    if (!/^[a-f0-9]{32}$/.test(userId)) throw new Error('Identificador de usuário inválido.');
    return path.join(this.dir, `${userId}.sqlite`);
  }

  private async get(userId: string): Promise<OpenUserDb> {
    const existing = this.open.get(userId);
    if (existing) {
      existing.lastUsed = Date.now();
      return existing;
    }

    const raw = new Database(this.fileOf(userId));
    raw.pragma('journal_mode = WAL');
    raw.pragma('foreign_keys = ON');
    raw.pragma('busy_timeout = 5000');
    const sql = adapt(raw);
    await migrate(sql);

    const entry: OpenUserDb = { raw, sql, queue: Promise.resolve(), lastUsed: Date.now() };
    this.open.set(userId, entry);
    this.evict();
    return entry;
  }

  private evict() {
    if (this.open.size <= MAX_OPEN) return;
    const oldest = [...this.open.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
    if (oldest) {
      const [id, entry] = oldest;
      this.open.delete(id);
      void entry.queue.finally(() => entry.raw.close());
    }
  }

  /** Executa `fn` com o banco do usuário, uma operação por vez por usuário. */
  async run<T>(userId: string, fn: (db: SqlDatabase, raw: Database.Database) => Promise<T>): Promise<T> {
    const entry = await this.get(userId);
    const next = entry.queue.then(() => fn(entry.sql, entry.raw));
    entry.queue = next.catch(() => undefined);
    return next;
  }

  /** Fecha e apaga o banco de um usuário (exclusão de conta). */
  async destroy(userId: string): Promise<void> {
    const entry = this.open.get(userId);
    if (entry) {
      await entry.queue;
      entry.raw.close();
      this.open.delete(userId);
    }
    for (const suffix of ['', '-wal', '-shm']) {
      fs.rmSync(`${this.fileOf(userId)}${suffix}`, { force: true });
    }
  }

  closeAll() {
    for (const entry of this.open.values()) entry.raw.close();
    this.open.clear();
  }
}
