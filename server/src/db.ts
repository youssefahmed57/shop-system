import { db, initDatabase } from './db-wrapper';
import bcrypt from 'bcryptjs';

export { db };

export async function initializeDatabase() {
  await initDatabase();
  db.exec(`
    -- Users table for admin authentication
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT,
      created_at TEXT DEFAULT (datetime('now', '+2 hours'))
    );

    -- Machines table
    CREATE TABLE IF NOT EXISTS machines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      opening_balance REAL NOT NULL DEFAULT 0,
      current_balance REAL NOT NULL DEFAULT 0,
      total_withdrawn REAL NOT NULL DEFAULT 0,
      total_profit REAL NOT NULL DEFAULT 0,
      total_transactions INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', '+2 hours')),
      updated_at TEXT DEFAULT (datetime('now', '+2 hours'))
    );

    -- Machine replenishments
    CREATE TABLE IF NOT EXISTS machine_replenishments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      machine_id INTEGER NOT NULL REFERENCES machines(id),
      amount REAL NOT NULL,
      source TEXT NOT NULL DEFAULT 'cash',
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now', '+2 hours')),
      created_by INTEGER REFERENCES users(id)
    );

    -- Machine audit log
    CREATE TABLE IF NOT EXISTS machine_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      machine_id INTEGER NOT NULL REFERENCES machines(id),
      field_changed TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      changed_by INTEGER REFERENCES users(id),
      changed_at TEXT DEFAULT (datetime('now', '+2 hours'))
    );

    -- Transactions table
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_type TEXT NOT NULL,
      machine_id INTEGER NOT NULL REFERENCES machines(id),
      customer_amount REAL NOT NULL,
      machine_amount REAL NOT NULL,
      net_profit REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'cash',
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      cancel_reason TEXT,
      cancelled_at TEXT,
      cancelled_by INTEGER REFERENCES users(id),
      transaction_date TEXT NOT NULL DEFAULT (datetime('now', '+2 hours')),
      created_at TEXT DEFAULT (datetime('now', '+2 hours')),
      created_by INTEGER REFERENCES users(id)
    );

    -- Customers table
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now', '+2 hours'))
    );

    -- Loans table
    CREATE TABLE IF NOT EXISTS loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      original_amount REAL NOT NULL,
      remaining_principal REAL NOT NULL,
      daily_fee_type TEXT NOT NULL DEFAULT 'fixed',
      daily_fee_value REAL NOT NULL DEFAULT 0,
      fee_basis TEXT NOT NULL DEFAULT 'original',
      fee_start_date TEXT NOT NULL,
      loan_start_date TEXT NOT NULL,
      accrued_fees REAL NOT NULL DEFAULT 0,
      total_paid REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now', '+2 hours')),
      updated_at TEXT DEFAULT (datetime('now', '+2 hours'))
    );

    -- Daily fee accruals log (to prevent duplicates)
    CREATE TABLE IF NOT EXISTS fee_accruals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER NOT NULL REFERENCES loans(id),
      accrual_date TEXT NOT NULL,
      fee_amount REAL NOT NULL,
      basis_amount REAL NOT NULL,
      created_at TEXT DEFAULT (datetime('now', '+2 hours')),
      UNIQUE(loan_id, accrual_date)
    );

    -- Loan payments
    CREATE TABLE IF NOT EXISTS loan_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER NOT NULL REFERENCES loans(id),
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      total_payment REAL NOT NULL,
      principal_portion REAL NOT NULL DEFAULT 0,
      fee_portion REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'cash',
      payment_date TEXT NOT NULL DEFAULT (datetime('now', '+2 hours')),
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now', '+2 hours')),
      created_by INTEGER REFERENCES users(id)
    );

    -- Cashbox entries
    CREATE TABLE IF NOT EXISTS cashbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT NOT NULL,
      reference_id INTEGER,
      reference_type TEXT,
      entry_date TEXT NOT NULL DEFAULT (datetime('now', '+2 hours')),
      created_at TEXT DEFAULT (datetime('now', '+2 hours')),
      created_by INTEGER REFERENCES users(id)
    );

    -- Expenses table
    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      expense_date TEXT NOT NULL DEFAULT (datetime('now', '+2 hours')),
      created_at TEXT DEFAULT (datetime('now', '+2 hours')),
      created_by INTEGER REFERENCES users(id)
    );

    -- Settings table
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now', '+2 hours'))
    );

    -- Wallets table for multiple Vodafone Cash & InstaPay accounts
    CREATE TABLE IF NOT EXISTS wallets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL, -- 'vodafone_cash' | 'instapay'
      name TEXT NOT NULL,
      phone_or_handle TEXT NOT NULL,
      balance REAL NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now', '+2 hours'))
    );

    -- Wallet operations table (سحب كاش، تحويل كاش، تبديل محافظ، تحويلات داخلية)
    CREATE TABLE IF NOT EXISTS wallet_operations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      op_type TEXT NOT NULL, -- 'cash_out', 'cash_in', 'wallet_to_wallet', 'drawer_transfer'
      from_wallet_id INTEGER REFERENCES wallets(id),
      to_wallet_id INTEGER REFERENCES wallets(id),
      amount REAL NOT NULL,
      fee REAL NOT NULL DEFAULT 0,
      net_amount REAL NOT NULL,
      client_name TEXT,
      client_phone TEXT,
      notes TEXT,
      operation_date TEXT NOT NULL DEFAULT (datetime('now', '+2 hours')),
      created_at TEXT DEFAULT (datetime('now', '+2 hours')),
      created_by INTEGER REFERENCES users(id)
    );
  `);

  // Safe schema migrations for existing database files
  try {
    const txCols = db.prepare("PRAGMA table_info(transactions)").all() as any[];
    if (!txCols.some(c => c.name === 'payment_method')) {
      db.exec("ALTER TABLE transactions ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'cash';");
    }
    if (!txCols.some(c => c.name === 'is_collected')) {
      db.exec("ALTER TABLE transactions ADD COLUMN is_collected INTEGER NOT NULL DEFAULT 1;");
    }
    if (!txCols.some(c => c.name === 'debtor_name')) {
      db.exec("ALTER TABLE transactions ADD COLUMN debtor_name TEXT;");
    }
    if (!txCols.some(c => c.name === 'collected_at')) {
      db.exec("ALTER TABLE transactions ADD COLUMN collected_at TEXT;");
    }
    if (!txCols.some(c => c.name === 'wallet_id')) {
      db.exec("ALTER TABLE transactions ADD COLUMN wallet_id INTEGER;");
    }
  } catch (e) {}

  try {
    const repCols = db.prepare("PRAGMA table_info(machine_replenishments)").all() as any[];
    if (!repCols.some(c => c.name === 'source')) {
      db.exec("ALTER TABLE machine_replenishments ADD COLUMN source TEXT NOT NULL DEFAULT 'cash';");
    }
  } catch (e) {}

  try {
    const payCols = db.prepare("PRAGMA table_info(loan_payments)").all() as any[];
    if (!payCols.some(c => c.name === 'payment_method')) {
      db.exec("ALTER TABLE loan_payments ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'cash';");
    }
  } catch (e) {}

  // Insert default machines if they don't exist
  const machineCount = db.prepare('SELECT COUNT(*) as count FROM machines').get() as { count: number };
  if (machineCount.count === 0) {
    db.prepare('INSERT INTO machines (name, opening_balance, current_balance) VALUES (?, ?, ?)').run('ماكينة 1', 0, 0);
    db.prepare('INSERT INTO machines (name, opening_balance, current_balance) VALUES (?, ?, ?)').run('ماكينة 2', 0, 0);
    db.prepare('INSERT INTO machines (name, opening_balance, current_balance) VALUES (?, ?, ?)').run('ماكينة 3', 0, 0);
  }

  // Insert default admin user if not exists
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (userCount.count === 0) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare('INSERT INTO users (username, password_hash, full_name) VALUES (?, ?, ?)').run('admin', hash, 'المدير');
  }

  // Default settings
  db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('shop_name', 'متجر الخدمات المالية')`).run();
  db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('timezone', 'Africa/Cairo')`).run();
  db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('currency', 'ج.م')`).run();

  // Insert default wallets if none exist
  const walletCount = (db.prepare('SELECT COUNT(*) as count FROM wallets').get() as { count: number }).count;
  if (walletCount === 0) {
    db.prepare('INSERT INTO wallets (type, name, phone_or_handle, balance) VALUES (?, ?, ?, ?)').run('vodafone_cash', 'فودافون كاش - الخط الأساسي', '010XXXXXXXX', 0);
    db.prepare('INSERT INTO wallets (type, name, phone_or_handle, balance) VALUES (?, ?, ?, ?)').run('instapay', 'إنستاباي - الحساب الرئيسي', 'shop@instapay', 0);
  }

  console.log('✅ Database initialized successfully');
}
