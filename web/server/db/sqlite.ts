import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type BindParams, type SqlJsStatic } from 'sql.js';

let sqlModule: SqlJsStatic | null = null;
let initPromise: Promise<SqlJsStatic> | null = null;

/** Carrega o motor SQLite em WebAssembly uma única vez por processo. */
export async function initSqlite(): Promise<SqlJsStatic> {
  if (sqlModule) return sqlModule;
  if (!initPromise) {
    initPromise = initSqlJs().then((mod) => {
      sqlModule = mod;
      return mod;
    });
  }
  return initPromise;
}

export interface PreparedStatement {
  run(...params: unknown[]): { lastInsertRowid: number; changes: number };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

function normalizeParams(params: unknown[]): BindParams {
  if (params.length === 0) return [];
  return params.map((value) => (value === undefined ? null : value)) as BindParams;
}

/**
 * Wrapper síncrono sobre sql.js com persistência atômica em arquivo `.sqlite` no disco.
 * Mantém a mesma API usada pelo AuthStore e UserDatabases sem dependências nativas C++.
 */
export class SqliteFileDb {
  private readonly raw: InstanceType<SqlJsStatic['Database']>;
  private inTransaction = false;
  private closed = false;

  constructor(private readonly filePath: string) {
    if (!sqlModule) {
      throw new Error('SQLite ainda não foi inicializado. Chame initSqlite() antes de createApp().');
    }
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath) : undefined;
    this.raw = existing && existing.length > 0 ? new sqlModule.Database(existing) : new sqlModule.Database();
  }

  private flush() {
    if (this.closed || this.inTransaction) return;
    const data = this.raw.export();
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.filePath);
  }

  pragma(expression: string, options?: { simple?: boolean }): unknown {
    const trimmed = expression.trim();
    // WAL e busy_timeout não se aplicam ao motor em memória/WASM.
    if (/^(journal_mode|busy_timeout)\s*=/i.test(trimmed)) return undefined;

    if (options?.simple) {
      const stmt = this.raw.prepare(`PRAGMA ${trimmed}`);
      try {
        if (!stmt.step()) return undefined;
        const row = stmt.get();
        return row[0];
      } finally {
        stmt.free();
      }
    }

    this.raw.exec(`PRAGMA ${trimmed}`);
    if (/^user_version\s*=/i.test(trimmed)) {
      this.flush();
    }
    return undefined;
  }

  exec(sql: string): void {
    const trimmed = sql.trim();
    this.raw.exec(sql);
    if (/^BEGIN\b/i.test(trimmed) && !/\b(COMMIT|ROLLBACK)\b/i.test(trimmed)) {
      this.inTransaction = true;
      return;
    }
    if (/^(COMMIT|ROLLBACK)\b/i.test(trimmed)) {
      this.inTransaction = false;
      if (/^COMMIT\b/i.test(trimmed)) this.flush();
      return;
    }
    if (!this.inTransaction && !/^PRAGMA\s+foreign_keys\s*=/i.test(trimmed)) {
      this.flush();
    }
  }

  prepare(sql: string): PreparedStatement {
    return {
      run: (...params: unknown[]) => {
        this.raw.run(sql, normalizeParams(params));
        const changes = this.raw.getRowsModified();
        let lastInsertRowid = 0;
        const idStmt = this.raw.prepare('SELECT last_insert_rowid() AS id');
        try {
          if (idStmt.step()) {
            lastInsertRowid = Number(idStmt.get()[0] ?? 0);
          }
        } finally {
          idStmt.free();
        }
        this.flush();
        return { lastInsertRowid, changes };
      },
      get: (...params: unknown[]) => {
        const stmt = this.raw.prepare(sql);
        try {
          stmt.bind(normalizeParams(params));
          return stmt.step() ? stmt.getAsObject() : undefined;
        } finally {
          stmt.free();
        }
      },
      all: (...params: unknown[]) => {
        const stmt = this.raw.prepare(sql);
        try {
          stmt.bind(normalizeParams(params));
          const rows: unknown[] = [];
          while (stmt.step()) rows.push(stmt.getAsObject());
          return rows;
        } finally {
          stmt.free();
        }
      },
    };
  }

  transaction<T>(fn: () => T): () => T {
    return () => {
      this.inTransaction = true;
      this.raw.exec('BEGIN;');
      try {
        const result = fn();
        this.raw.exec('COMMIT;');
        this.inTransaction = false;
        this.flush();
        return result;
      } catch (error) {
        this.inTransaction = false;
        try {
          this.raw.exec('ROLLBACK;');
        } catch {
          // Ignore rollback errors if transaction already closed
        }
        throw error;
      }
    };
  }

  close(): void {
    if (this.closed) return;
    this.flush();
    this.closed = true;
    this.raw.close();
  }
}
