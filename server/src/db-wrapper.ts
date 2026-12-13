// db-wrapper.ts
// Dual-engine SQLite compatibility wrapper:
// - Engine 1: Node.js 22.5+ built-in 'node:sqlite' (DatabaseSync)
// - Engine 2: Universal WebAssembly SQLite via 'sql.js' (Works on Node 14/16/18 on Windows 7 SP1)
// Both engines share the exact same 'shop.db' SQLite file.

import path from 'path';
import fs from 'fs';

export const DB_DIR = path.resolve(__dirname, '../data');
export const DB_PATH = path.join(DB_DIR, 'shop.db');

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

type Row = Record<string, unknown>;

// Try loading built-in node:sqlite (available in Node 22.5+)
let DatabaseSyncClass: any = null;
try {
  DatabaseSyncClass = require('node:sqlite').DatabaseSync;
} catch {
  // Not available on Node 14/16/18 (e.g. Windows 7)
}

let _nativeDb: any = null;
let _sqlJsDb: any = null;
let _SQL: any = null;
let _isSqlJs = false;
let _inTx = false;

function persistSqlJs() {
  if (_sqlJsDb && !_inTx) {
    try {
      const data = _sqlJsDb.export();
      fs.writeFileSync(DB_PATH, Buffer.from(data));
    } catch (e) {
      console.error('Failed to persist SQLite to disk:', e);
    }
  }
}

function initPragmas(targetDb: any) {
  try {
    targetDb.exec("PRAGMA journal_mode = WAL;");
    targetDb.exec("PRAGMA foreign_keys = ON;");
  } catch {}
}

export async function initDatabase(): Promise<void> {
  if (DatabaseSyncClass) {
    // Engine 1: Native Node 22+ SQLite
    if (!_nativeDb) {
      _nativeDb = new DatabaseSyncClass(DB_PATH);
      initPragmas(_nativeDb);
      _isSqlJs = false;
    }
    return;
  }

  // Engine 2: sql.js WebAssembly SQLite (for Windows 7 & Node 16/18)
  if (!_sqlJsDb) {
    const initSqlJs = require('sql.js');
    _SQL = await initSqlJs();
    if (fs.existsSync(DB_PATH)) {
      try {
        const buffer = fs.readFileSync(DB_PATH);
        _sqlJsDb = new _SQL.Database(buffer);
      } catch (e) {
        console.warn('Could not read existing shop.db, creating fresh database:', e);
        _sqlJsDb = new _SQL.Database();
      }
    } else {
      _sqlJsDb = new _SQL.Database();
      persistSqlJs();
    }
    _isSqlJs = true;
    console.log('✅ SQLite initialized using universal WebAssembly engine (Windows 7 compatible)');
  }
}

/** Pre-initialize synchronously if native engine is available */
if (DatabaseSyncClass) {
  _nativeDb = new DatabaseSyncClass(DB_PATH);
  initPragmas(_nativeDb);
  _isSqlJs = false;
}

class Statement {
  private sql: string;

  constructor(sql: string) {
    this.sql = sql;
  }

  run(...args: unknown[]): { lastInsertRowid: number; changes: number } {
    if (!_isSqlJs && _nativeDb) {
      const stmt = _nativeDb.prepare(this.sql);
      const result = stmt.run(...(args as Parameters<typeof stmt.run>));
      return {
        lastInsertRowid: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      };
    }

    if (_sqlJsDb) {
      const cleanArgs = args.map(a => a === undefined ? null : a);
      if (cleanArgs.length === 0) {
        _sqlJsDb.run(this.sql);
      } else {
        _sqlJsDb.run(this.sql, cleanArgs);
      }
      const changes = _sqlJsDb.getRowsModified();
      const res = _sqlJsDb.exec("SELECT last_insert_rowid() as id");
      const lastInsertRowid = (res && res[0] && res[0].values && res[0].values[0]) ? Number(res[0].values[0][0]) : 0;
      persistSqlJs();
      return { lastInsertRowid, changes };
    }

    throw new Error('Database not initialized');
  }

  get(...args: unknown[]): Row | undefined {
    if (!_isSqlJs && _nativeDb) {
      const stmt = _nativeDb.prepare(this.sql);
      if (args.length === 0) {
        return stmt.get() as Row | undefined;
      }
      return stmt.get(...(args as Parameters<typeof stmt.get>)) as Row | undefined;
    }

    if (_sqlJsDb) {
      const stmt = _sqlJsDb.prepare(this.sql);
      const cleanArgs = args.map(a => a === undefined ? null : a);
      if (cleanArgs.length > 0) {
        stmt.bind(cleanArgs);
      }
      let row: Row | undefined = undefined;
      if (stmt.step()) {
        row = stmt.getAsObject() as Row;
      }
      stmt.free();
      return row;
    }

    throw new Error('Database not initialized');
  }

  all(...args: unknown[]): Row[] {
    if (!_isSqlJs && _nativeDb) {
      const stmt = _nativeDb.prepare(this.sql);
      if (args.length === 0) {
        return stmt.all() as Row[];
      }
      return stmt.all(...(args as Parameters<typeof stmt.all>)) as Row[];
    }

    if (_sqlJsDb) {
      const stmt = _sqlJsDb.prepare(this.sql);
      const cleanArgs = args.map(a => a === undefined ? null : a);
      if (cleanArgs.length > 0) {
        stmt.bind(cleanArgs);
      }
      const rows: Row[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as Row);
      }
      stmt.free();
      return rows;
    }

    throw new Error('Database not initialized');
  }
}

// Track nesting depth for transactions
let _txDepth = 0;
let _savepointCount = 0;

function runTransaction<T>(fn: () => T): T {
  if (!_isSqlJs && _nativeDb) {
    if (_txDepth === 0) {
      _nativeDb.exec('BEGIN');
      _txDepth++;
      try {
        const result = fn();
        _nativeDb.exec('COMMIT');
        return result;
      } catch (e) {
        try { _nativeDb.exec('ROLLBACK'); } catch {}
        throw e;
      } finally {
        _txDepth--;
      }
    } else {
      const sp = `sp_${++_savepointCount}`;
      _nativeDb.exec(`SAVEPOINT ${sp}`);
      _txDepth++;
      try {
        const result = fn();
        _nativeDb.exec(`RELEASE ${sp}`);
        return result;
      } catch (e) {
        try { _nativeDb.exec(`ROLLBACK TO ${sp}`); _nativeDb.exec(`RELEASE ${sp}`); } catch {}
        throw e;
      } finally {
        _txDepth--;
      }
    }
  }

  if (_sqlJsDb) {
    const wasInTx = _inTx;
    _inTx = true;
    if (_txDepth === 0) {
      _sqlJsDb.run('BEGIN');
      _txDepth++;
      try {
        const result = fn();
        _sqlJsDb.run('COMMIT');
        _inTx = wasInTx;
        persistSqlJs();
        return result;
      } catch (e) {
        try { _sqlJsDb.run('ROLLBACK'); } catch {}
        _inTx = wasInTx;
        throw e;
      } finally {
        _txDepth--;
        _inTx = wasInTx;
      }
    } else {
      const sp = `sp_${++_savepointCount}`;
      _sqlJsDb.run(`SAVEPOINT ${sp}`);
      _txDepth++;
      try {
        const result = fn();
        _sqlJsDb.run(`RELEASE ${sp}`);
        _inTx = wasInTx;
        return result;
      } catch (e) {
        try { _sqlJsDb.run(`ROLLBACK TO ${sp}`); _sqlJsDb.run(`RELEASE ${sp}`); } catch {}
        _inTx = wasInTx;
        throw e;
      } finally {
        _txDepth--;
        _inTx = wasInTx;
      }
    }
  }

  throw new Error('Database not initialized');
}

export const db = {
  prepare(sql: string): Statement {
    return new Statement(sql);
  },

  exec(sql: string): void {
    if (!_isSqlJs && _nativeDb) {
      _nativeDb.exec(sql);
      return;
    }
    if (_sqlJsDb) {
      _sqlJsDb.run(sql);
      persistSqlJs();
      return;
    }
    throw new Error('Database not initialized');
  },

  pragma(str: string): void {
    if (!_isSqlJs && _nativeDb) {
      try { _nativeDb.exec(`PRAGMA ${str};`); } catch {}
      return;
    }
    if (_sqlJsDb) {
      try { _sqlJsDb.run(`PRAGMA ${str};`); } catch {}
      return;
    }
  },

  transaction<T>(fn: () => T): () => T {
    return () => runTransaction(fn);
  },

  restore(backupFilePath: string): void {
    if (!_isSqlJs && _nativeDb) {
      const testDb = new DatabaseSyncClass(backupFilePath);
      testDb.exec("PRAGMA integrity_check;");
      testDb.close();
      _nativeDb.close();
      fs.copyFileSync(backupFilePath, DB_PATH);
      try { fs.unlinkSync(`${DB_PATH}-wal`); } catch {}
      try { fs.unlinkSync(`${DB_PATH}-shm`); } catch {}
      _nativeDb = new DatabaseSyncClass(DB_PATH);
      initPragmas(_nativeDb);
      return;
    }

    if (_sqlJsDb && _SQL) {
      const buffer = fs.readFileSync(backupFilePath);
      _sqlJsDb.close();
      _sqlJsDb = new _SQL.Database(buffer);
      fs.writeFileSync(DB_PATH, buffer);
      return;
    }
  }
};

export type { Row };
