import { DatabaseSync } from 'node:sqlite';
import * as path from 'path';

const dbPath = path.resolve(__dirname, 'data/shop.db');
const db = new DatabaseSync(dbPath);

console.log('--- تصفير جميع العمليات والحركات والماكينات ---');

db.exec(`
  -- حذف حركات العمليات
  DELETE FROM transactions;
  DELETE FROM cashbox;
  DELETE FROM loan_payments;
  DELETE FROM fee_accruals;
  DELETE FROM loans;
  DELETE FROM expenses;
  DELETE FROM machine_replenishments;
  DELETE FROM machine_audit;
  DELETE FROM customers;

  -- تصفير عدادات وأرصدة الماكينات
  UPDATE machines SET
    opening_balance = 0,
    current_balance = 0,
    total_withdrawn = 0,
    total_profit = 0,
    total_transactions = 0,
    updated_at = datetime('now', '+2 hours');

  -- تصفير الترقيم التلقائي
  DELETE FROM sqlite_sequence WHERE name IN (
    'transactions', 'cashbox', 'loan_payments', 'fee_accruals',
    'loans', 'expenses', 'machine_replenishments', 'machine_audit', 'customers'
  );

  PRAGMA wal_checkpoint(TRUNCATE);
`);

const txCount = (db.prepare('SELECT COUNT(*) as c FROM transactions').get() as any).c;
const cashboxCount = (db.prepare('SELECT COUNT(*) as c FROM cashbox').get() as any).c;
const loansCount = (db.prepare('SELECT COUNT(*) as c FROM loans').get() as any).c;
const machines = db.prepare('SELECT id, name, current_balance, opening_balance FROM machines').all();

console.log('✅ تم تصفير جميع العمليات بنجاح!');
console.log('Transactions remaining:', txCount);
console.log('Cashbox entries remaining:', cashboxCount);
console.log('Loans remaining:', loansCount);
console.log('Machines reset state:', machines);
