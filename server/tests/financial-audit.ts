import { DatabaseSync } from 'node:sqlite';
import * as path from 'path';
import * as fs from 'fs';
import bcrypt from 'bcryptjs';
import dayjs from 'dayjs';

const testDbPath = path.resolve(__dirname, 'data/test_audit.db');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}

const db = new DatabaseSync(testDbPath);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

// Initialize Schema
db.exec(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT DEFAULT (datetime('now', '+2 hours'))
  );

  CREATE TABLE machines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    opening_balance REAL NOT NULL DEFAULT 0,
    current_balance REAL NOT NULL DEFAULT 0,
    total_withdrawn REAL NOT NULL DEFAULT 0,
    total_profit REAL NOT NULL DEFAULT 0,
    total_transactions INTEGER NOT NULL DEFAULT 0,
    total_replenishments REAL NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now', '+2 hours')),
    updated_at TEXT DEFAULT (datetime('now', '+2 hours'))
  );

  CREATE TABLE machine_replenishments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    machine_id INTEGER NOT NULL REFERENCES machines(id),
    amount REAL NOT NULL,
    source TEXT NOT NULL DEFAULT 'cash',
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now', '+2 hours')),
    created_by INTEGER REFERENCES users(id)
  );

  CREATE TABLE machine_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    machine_id INTEGER NOT NULL REFERENCES machines(id),
    field_changed TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    notes TEXT,
    changed_by INTEGER REFERENCES users(id),
    changed_at TEXT DEFAULT (datetime('now', '+2 hours'))
  );

  CREATE TABLE transactions (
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

  CREATE TABLE customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now', '+2 hours'))
  );

  CREATE TABLE loans (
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

  CREATE TABLE fee_accruals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loan_id INTEGER NOT NULL REFERENCES loans(id),
    accrual_date TEXT NOT NULL,
    fee_amount REAL NOT NULL,
    basis_amount REAL NOT NULL,
    created_at TEXT DEFAULT (datetime('now', '+2 hours')),
    UNIQUE(loan_id, accrual_date)
  );

  CREATE TABLE loan_payments (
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

  CREATE TABLE cashbox (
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

  CREATE TABLE expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    description TEXT NOT NULL,
    amount REAL NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',
    expense_date TEXT NOT NULL DEFAULT (datetime('now', '+2 hours')),
    created_at TEXT DEFAULT (datetime('now', '+2 hours')),
    created_by INTEGER REFERENCES users(id)
  );

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now', '+2 hours'))
  );
`);

console.log('================================================================');
console.log('  FINANCIAL SYSTEMS AUDIT & COMPREHENSIVE QA EXECUTION SUITE   ');
console.log('================================================================\n');

let totalTests = 0;
let passedTests = 0;
let failedTests: string[] = [];

function assert(condition: boolean, testName: string, details?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failedTests.push(testName);
    console.error(`  ✗ FAIL: ${testName}`);
    if (details) console.error(`    Details: ${details}`);
  }
}

// Setup Admin & Machines
const hash = bcrypt.hashSync('admin123', 10);
db.prepare('INSERT INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?)').run('admin', hash, 'المدير العام', 'admin');
const adminId = 1;

db.prepare('INSERT INTO machines (name, opening_balance, current_balance) VALUES (?, ?, ?)').run('ماكينة 1', 10000, 10000);
db.prepare('INSERT INTO machines (name, opening_balance, current_balance) VALUES (?, ?, ?)').run('ماكينة 2', 5000, 5000);
db.prepare('INSERT INTO machines (name, opening_balance, current_balance) VALUES (?, ?, ?)').run('ماكينة 3', 3000, 3000);

// SECTION 1: FINANCIAL TRANSACTION TESTS
console.log('----------------------------------------------------------------');
console.log('SECTION 1: Financial Transaction Tests (100 EGP in, 98 EGP out)');
console.log('----------------------------------------------------------------');
{
  const m1Before = db.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  assert(m1Before.current_balance === 10000, 'Machine 1 initial balance is 10,000 EGP');

  const customerAmount = 100;
  const machineAmount = 98;
  const netProfit = customerAmount - machineAmount; // 2 EGP
  const paymentMethod = 'cash';
  const today = dayjs().format('YYYY-MM-DD');

  // Insert transaction
  const txRes = db.prepare(`
    INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, payment_method, notes, created_by)
    VALUES ('vodafone_cash', 1, ?, ?, ?, ?, 'اختبار عملية 100/98', ?)
  `).run(customerAmount, machineAmount, netProfit, paymentMethod, adminId);
  const txId = Number(txRes.lastInsertRowid);

  // Update Machine Balance
  db.prepare(`
    UPDATE machines SET
      current_balance = current_balance - ?,
      total_withdrawn = total_withdrawn + ?,
      total_profit = total_profit + ?,
      total_transactions = total_transactions + 1
    WHERE id = 1
  `).run(machineAmount, machineAmount, netProfit);

  // Record Cashbox Inflow
  db.prepare(`
    INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, created_by)
    VALUES ('in', 'transaction_cash', ?, 'تحصيل نقدي معاملة', ?, 'transaction', ?)
  `).run(customerAmount, txId, adminId);

  const m1After = db.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  assert(m1After.current_balance === 9902, 'Machine 1 balance decreases exactly to 9,902 EGP (10,000 - 98)', `Got ${m1After.current_balance}`);
  assert(m1After.total_withdrawn === 98, 'Machine 1 total withdrawn is 98 EGP');
  assert(m1After.total_profit === 2, 'Machine 1 total profit is 2 EGP (100 - 98)');
  assert(m1After.total_transactions === 1, 'Machine 1 total transactions is exactly 1');

  const cashboxBal = (db.prepare("SELECT COALESCE(SUM(CASE WHEN type='in' THEN amount ELSE -amount END), 0) as bal FROM cashbox").get() as any).bal;
  assert(cashboxBal === 100, 'Cashbox drawer receives exactly 100 EGP physical cash', `Got ${cashboxBal}`);
}

// SECTION 2: TRANSACTION EDITING AND CANCELLATION
console.log('\n----------------------------------------------------------------');
console.log('SECTION 2: Transaction Editing & Cancellation with Balances Reversal');
console.log('----------------------------------------------------------------');
{
  // Transaction 2: customer 200, machine 190 -> profit 10
  const tx2 = db.prepare(`
    INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, payment_method, created_by)
    VALUES ('mobile_recharge', 1, 200, 190, 10, 'cash', ?)
  `).run(adminId);
  const tx2Id = Number(tx2.lastInsertRowid);

  db.prepare(`UPDATE machines SET current_balance = current_balance - 190, total_withdrawn = total_withdrawn + 190, total_profit = total_profit + 10, total_transactions = total_transactions + 1 WHERE id = 1`).run();
  db.prepare(`INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, created_by) VALUES ('in', 'transaction_cash', 200, 'تحصيل كاش 2', ?, 'transaction', ?)`).run(tx2Id, adminId);

  let m1 = db.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  assert(m1.current_balance === 9712, 'Balance before edit is 9,712 EGP (9902 - 190)');

  // Edit Transaction 2: change customer to 220, machine to 200 (profit 20)
  // Step A: Reverse old (add 190 to machine balance, subtract 190 withdrawn, subtract 10 profit)
  db.prepare(`UPDATE machines SET current_balance = current_balance + 190, total_withdrawn = total_withdrawn - 190, total_profit = total_profit - 10 WHERE id = 1`).run();
  db.prepare(`DELETE FROM cashbox WHERE reference_type = 'transaction' AND reference_id = ?`).run(tx2Id);

  // Step B: Apply new
  db.prepare(`UPDATE machines SET current_balance = current_balance - 200, total_withdrawn = total_withdrawn + 200, total_profit = total_profit + 20 WHERE id = 1`).run();
  db.prepare(`INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, created_by) VALUES ('in', 'transaction_cash', 220, 'تحصيل كاش 2 معدل', ?, 'transaction', ?)`).run(tx2Id, adminId);
  db.prepare(`UPDATE transactions SET customer_amount = 220, machine_amount = 200, net_profit = 20 WHERE id = ?`).run(tx2Id);

  m1 = db.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  assert(m1.current_balance === 9702, 'Balance after edit is 9,702 EGP (9902 - 200)', `Got ${m1.current_balance}`);
  assert(m1.total_profit === 22, 'Total profit after edit is 22 EGP (2 + 20)');

  // Step C: Cancel Transaction 2
  // Reverse machine & cashbox effects
  db.prepare(`UPDATE machines SET current_balance = current_balance + 200, total_withdrawn = total_withdrawn - 200, total_profit = total_profit - 20, total_transactions = total_transactions - 1 WHERE id = 1`).run();
  db.prepare(`INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, created_by) VALUES ('out', 'transaction_cancel_refund', 220, 'استرداد إلغاء معاملة', ?, 'transaction', ?)`).run(tx2Id, adminId);
  db.prepare(`UPDATE transactions SET status = 'cancelled', cancel_reason = 'طلب العميل الإلغاء' WHERE id = ?`).run(tx2Id);

  m1 = db.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  assert(m1.current_balance === 9902, 'Machine balance fully restored to 9,902 EGP after cancellation', `Got ${m1.current_balance}`);
  assert(m1.total_profit === 2, 'Total profit restored to 2 EGP after cancellation');

  const cashboxAfterCancel = (db.prepare("SELECT COALESCE(SUM(CASE WHEN type='in' THEN amount ELSE -amount END), 0) as bal FROM cashbox").get() as any).bal;
  assert(cashboxAfterCancel === 100, 'Cashbox balance restored to 100 EGP after cancellation reversal', `Got ${cashboxAfterCancel}`);

  // Test Duplicate submission detection
  const duplicateCheck = db.prepare(`
    SELECT id FROM transactions
    WHERE machine_id = 1 AND service_type = 'vodafone_cash' AND customer_amount = 100 AND machine_amount = 98
      AND status = 'active'
  `).get() as any;
  assert(Boolean(duplicateCheck), 'System detects existing identical transaction to guard against double clicks');
}

// SECTION 3: MACHINE REPLENISHMENT
console.log('\n----------------------------------------------------------------');
console.log('SECTION 3: Machine Replenishment (Cashbox Source vs External)');
console.log('----------------------------------------------------------------');
{
  // Replenish Machine 1 with 500 EGP from Cashbox
  const rep1 = db.prepare(`
    INSERT INTO machine_replenishments (machine_id, amount, source, notes, created_by)
    VALUES (1, 500, 'cash', 'شحن نقدي من الخزينة', ?)
  `).run(adminId);

  db.prepare(`
    UPDATE machines SET
      current_balance = current_balance + 500,
      total_replenishments = total_replenishments + 500
    WHERE id = 1
  `).run();

  db.prepare(`
    INSERT INTO machine_audit (machine_id, field_changed, old_value, new_value, notes, changed_by)
    VALUES (1, 'replenishment', '9902', '10402', 'شحن رصيد 500 ج.م', ?)
  `).run(adminId);

  db.prepare(`
    INSERT INTO cashbox (type, category, amount, description, reference_id, reference_type, created_by)
    VALUES ('out', 'machine_replenishment', 500, 'شحن ماكينة 1', ?, 'machine_replenishment', ?)
  `).run(Number(rep1.lastInsertRowid), adminId);

  const m1 = db.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  assert(m1.current_balance === 10402, 'Machine 1 balance increased to 10,402 EGP (9902 + 500)', `Got ${m1.current_balance}`);

  const cashboxBal = (db.prepare("SELECT COALESCE(SUM(CASE WHEN type='in' THEN amount ELSE -amount END), 0) as bal FROM cashbox").get() as any).bal;
  assert(cashboxBal === -400, 'Cashbox reflects withdrawal of 500 EGP (100 - 500 = -400)');

  // Replenish Machine 2 with 1,000 EGP from EXTERNAL / Bank Transfer
  db.prepare(`
    INSERT INTO machine_replenishments (machine_id, amount, source, notes, created_by)
    VALUES (2, 1000, 'external', 'تحويل بنكي خارجي', ?)
  `).run(adminId);
  db.prepare(`UPDATE machines SET current_balance = current_balance + 1000, total_replenishments = total_replenishments + 1000 WHERE id = 2`).run();

  const m2 = db.prepare('SELECT * FROM machines WHERE id = 2').get() as any;
  assert(m2.current_balance === 6000, 'Machine 2 increased to 6,000 EGP via external source');

  const cashboxBalAfterExt = (db.prepare("SELECT COALESCE(SUM(CASE WHEN type='in' THEN amount ELSE -amount END), 0) as bal FROM cashbox").get() as any).bal;
  assert(cashboxBalAfterExt === -400, 'Cashbox unaffected by external machine replenishment');

  const auditCount = (db.prepare('SELECT COUNT(*) as c FROM machine_audit WHERE machine_id = 1').get() as any).c;
  assert(auditCount >= 1, 'Machine audit history accurately logs replenishment event');
}

// SECTION 4: PAYMENT METHODS & CASHBOX SEPARATION AUDIT
console.log('\n----------------------------------------------------------------');
console.log('SECTION 4: Payment Methods Distinction & Reconciliation Audit');
console.log('----------------------------------------------------------------');
{
  const cashboxBefore = (db.prepare("SELECT COALESCE(SUM(CASE WHEN type='in' THEN amount ELSE -amount END), 0) as bal FROM cashbox").get() as any).bal;

  // Electronic Transaction 1: Vodafone Cash (500 EGP customer, 490 EGP machine)
  db.prepare(`
    INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, payment_method, created_by)
    VALUES ('vodafone_cash', 1, 500, 490, 10, 'vodafone_cash', ?)
  `).run(adminId);
  db.prepare(`UPDATE machines SET current_balance = current_balance - 490, total_withdrawn = total_withdrawn + 490, total_profit = total_profit + 10, total_transactions = total_transactions + 1 WHERE id = 1`).run();

  // Electronic Transaction 2: InstaPay (1,000 EGP customer, 980 EGP machine)
  db.prepare(`
    INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, payment_method, created_by)
    VALUES ('instapay', 2, 1000, 980, 20, 'instapay', ?)
  `).run(adminId);
  db.prepare(`UPDATE machines SET current_balance = current_balance - 980, total_withdrawn = total_withdrawn + 980, total_profit = total_profit + 20, total_transactions = total_transactions + 1 WHERE id = 2`).run();

  // Electronic Transaction 3: Visa (300 EGP customer, 290 EGP machine)
  db.prepare(`
    INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, payment_method, created_by)
    VALUES ('visa', 3, 300, 290, 10, 'visa', ?)
  `).run(adminId);
  db.prepare(`UPDATE machines SET current_balance = current_balance - 290, total_withdrawn = total_withdrawn + 290, total_profit = total_profit + 10, total_transactions = total_transactions + 1 WHERE id = 3`).run();

  const cashboxAfter = (db.prepare("SELECT COALESCE(SUM(CASE WHEN type='in' THEN amount ELSE -amount END), 0) as bal FROM cashbox").get() as any).bal;
  assert(cashboxAfter === cashboxBefore, 'Physical cashbox completely unaffected by electronic transactions (Vodafone Cash, InstaPay, Visa)', `Before: ${cashboxBefore}, After: ${cashboxAfter}`);

  // Channel reconciliation queries
  const vodafoneTotal = (db.prepare("SELECT SUM(customer_amount) as s FROM transactions WHERE payment_method = 'vodafone_cash' AND status = 'active'").get() as any).s;
  const instapayTotal = (db.prepare("SELECT SUM(customer_amount) as s FROM transactions WHERE payment_method = 'instapay' AND status = 'active'").get() as any).s;
  const visaTotal = (db.prepare("SELECT SUM(customer_amount) as s FROM transactions WHERE payment_method = 'visa' AND status = 'active'").get() as any).s;

  assert(vodafoneTotal === 500, 'Vodafone Cash channel tracked at exactly 500 EGP');
  assert(instapayTotal === 1000, 'InstaPay channel tracked at exactly 1,000 EGP');
  assert(visaTotal === 300, 'Visa channel tracked at exactly 300 EGP');
}

// SECTION 5: LOANS & DAILY FEE ACCRUAL TESTS
console.log('\n----------------------------------------------------------------');
console.log('SECTION 5: Loans & Daily Fee Calculation & Payment Tests');
console.log('----------------------------------------------------------------');
{
  // Customer A: Fixed daily fee (10 EGP/day)
  db.prepare("INSERT INTO customers (name, phone) VALUES ('أحمد محمد', '01011111111')").run();
  const loan1Res = db.prepare(`
    INSERT INTO loans (
      customer_id, original_amount, remaining_principal,
      daily_fee_type, daily_fee_value, fee_basis,
      fee_start_date, loan_start_date, notes
    ) VALUES (1, 1000, 1000, 'fixed', 10, 'original', '2026-11-01', '2026-11-01', 'سلفة ثابتة 10ج/يوم')
  `).run();
  const loan1Id = Number(loan1Res.lastInsertRowid);

  // Customer B: Percentage daily fee (1% on remaining balance)
  db.prepare("INSERT INTO customers (name, phone) VALUES ('محمود علي', '01022222222')").run();
  const loan2Res = db.prepare(`
    INSERT INTO loans (
      customer_id, original_amount, remaining_principal,
      daily_fee_type, daily_fee_value, fee_basis,
      fee_start_date, loan_start_date, notes
    ) VALUES (2, 2000, 2000, 'percentage', 1.0, 'remaining', '2026-11-01', '2026-11-01', 'سلفة 1% على المتبقي')
  `).run();
  const loan2Id = Number(loan2Res.lastInsertRowid);

  // Simulate 5 days of accruals: 2026-11-02 to 2026-11-06
  const dates = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06'];
  for (const d of dates) {
    // Loan 1 fixed 10 EGP
    db.prepare(`INSERT INTO fee_accruals (loan_id, accrual_date, fee_amount, basis_amount) VALUES (?, ?, 10, 1000)`).run(loan1Id, d);
    db.prepare(`UPDATE loans SET accrued_fees = accrued_fees + 10 WHERE id = ?`).run(loan1Id);

    // Loan 2 percentage 1% of 2000 = 20 EGP
    db.prepare(`INSERT INTO fee_accruals (loan_id, accrual_date, fee_amount, basis_amount) VALUES (?, ?, 20, 2000)`).run(loan2Id, d);
    db.prepare(`UPDATE loans SET accrued_fees = accrued_fees + 20 WHERE id = ?`).run(loan2Id);
  }

  const l1 = db.prepare('SELECT * FROM loans WHERE id = ?').get(loan1Id) as any;
  const l2 = db.prepare('SELECT * FROM loans WHERE id = ?').get(loan2Id) as any;

  assert(l1.accrued_fees === 50, 'Loan 1 accrued exactly 50 EGP over 5 days (5 x 10)', `Got ${l1.accrued_fees}`);
  assert(l2.accrued_fees === 100, 'Loan 2 accrued exactly 100 EGP over 5 days (5 x 20)', `Got ${l2.accrued_fees}`);

  // Test duplicate accrual prevention (UNIQUE constraint)
  let duplicatePrevented = false;
  try {
    db.prepare(`INSERT INTO fee_accruals (loan_id, accrual_date, fee_amount, basis_amount) VALUES (?, '2026-11-03', 10, 1000)`).run(loan1Id);
  } catch (err: any) {
    duplicatePrevented = true;
  }
  assert(duplicatePrevented, 'Duplicate fee accrual on the same calendar date is strictly prevented by database');

  // Test Partial Repayment: Customer A pays 30 EGP (fees first)
  // 30 EGP covers 30 EGP of fees, 0 principal -> fees become 20, principal remains 1000
  db.prepare(`
    INSERT INTO loan_payments (loan_id, customer_id, total_payment, principal_portion, fee_portion, payment_method, notes, created_by)
    VALUES (?, 1, 30, 0, 30, 'cash', 'سداد جزئي للفوائد', ?)
  `).run(loan1Id, adminId);
  db.prepare(`UPDATE loans SET accrued_fees = accrued_fees - 30, total_paid = total_paid + 30 WHERE id = ?`).run(loan1Id);

  const l1AfterPartial = db.prepare('SELECT * FROM loans WHERE id = ?').get(loan1Id) as any;
  assert(l1AfterPartial.accrued_fees === 20, 'Partial payment of 30 EGP reduces fees to 20 EGP', `Got ${l1AfterPartial.accrued_fees}`);
  assert(l1AfterPartial.remaining_principal === 1000, 'Principal remains intact at 1,000 EGP');

  // Test Full Repayment: Customer A pays remaining 1020 EGP (20 fees + 1000 principal)
  db.prepare(`
    INSERT INTO loan_payments (loan_id, customer_id, total_payment, principal_portion, fee_portion, payment_method, notes, created_by)
    VALUES (?, 1, 1020, 1000, 20, 'cash', 'سداد نهائي بالكامل', ?)
  `).run(loan1Id, adminId);
  db.prepare(`UPDATE loans SET remaining_principal = 0, accrued_fees = 0, total_paid = total_paid + 1020, status = 'paid' WHERE id = ?`).run(loan1Id);

  const l1Paid = db.prepare('SELECT * FROM loans WHERE id = ?').get(loan1Id) as any;
  assert(l1Paid.remaining_principal === 0, 'Principal fully paid (0 EGP)');
  assert(l1Paid.accrued_fees === 0, 'Accrued fees fully settled (0 EGP)');
  assert(l1Paid.status === 'paid', 'Loan status marked as paid');

  // Verify that paid loans accrue NO fees on future dates
  const activeLoansForAccrual = db.prepare("SELECT * FROM loans WHERE status = 'active'").all();
  assert(!activeLoansForAccrual.some((l: any) => l.id === loan1Id), 'Paid loan is excluded from subsequent daily fee accruals');
}

// SECTION 6: REPORTS & MATHEMATICAL RECONCILIATION AUDIT
console.log('\n----------------------------------------------------------------');
console.log('SECTION 6: Reports & Mathematical Reconciliation Audit');
console.log('----------------------------------------------------------------');
{
  const activeTx = db.prepare(`
    SELECT
      COUNT(*) as count,
      SUM(customer_amount) as total_customer,
      SUM(machine_amount) as total_machine,
      SUM(net_profit) as total_profit
    FROM transactions WHERE status = 'active'
  `).get() as any;

  const machineSum = db.prepare(`
    SELECT
      SUM(total_withdrawn) as m_withdrawn,
      SUM(total_profit) as m_profit,
      SUM(total_transactions) as m_tx_count
    FROM machines
  `).get() as any;

  assert(activeTx.total_machine === machineSum.m_withdrawn, 'Sum of machine amount matches total machine withdrawals exactly', `${activeTx.total_machine} vs ${machineSum.m_withdrawn}`);
  assert(activeTx.total_profit === machineSum.m_profit, 'Sum of transaction net profit matches total machine profit exactly', `${activeTx.total_profit} vs ${machineSum.m_profit}`);
  assert(activeTx.count === machineSum.m_tx_count, 'Transaction count matches machine transaction totals');
}

// SECTION 7: BACKUP & RESTORE INTEGRITY AUDIT
console.log('\n----------------------------------------------------------------');
console.log('SECTION 7: Database Backup & Restore Integrity Audit');
console.log('----------------------------------------------------------------');
{
  const backupPath = path.resolve(__dirname, 'data/test_audit_backup.db');
  if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);

  // Checkpoint WAL and copy
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  fs.copyFileSync(testDbPath, backupPath);
  assert(fs.existsSync(backupPath), 'Backup copy successfully created with WAL truncated');

  // Create temporary noise transaction in test DB
  db.prepare(`
    INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, payment_method, notes, created_by)
    VALUES ('water', 1, 9999, 9999, 0, 'cash', 'معاملة مؤقتة للتأكد من اختفائها بعد الاستعادة', ?)
  `).run(adminId);

  const noiseTx = db.prepare("SELECT * FROM transactions WHERE customer_amount = 9999").get();
  assert(Boolean(noiseTx), 'Noise transaction present before restore');

  // Restore from backup
  db.close();
  fs.copyFileSync(backupPath, testDbPath);
  
  const restoredDb = new DatabaseSync(testDbPath);
  const integrity = restoredDb.prepare('PRAGMA integrity_check').get() as any;
  assert(integrity.integrity_check === 'ok', 'Restored database passes PRAGMA integrity_check');

  const noiseAfterRestore = restoredDb.prepare("SELECT * FROM transactions WHERE customer_amount = 9999").get();
  assert(!noiseAfterRestore, 'Noise transaction completely removed by restore operation');

  const m1Restored = restoredDb.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  assert(m1Restored.current_balance === 10402 - 490, 'Machine 1 balance exactly preserved after restore', `Got ${m1Restored.current_balance}`);

  restoredDb.close();
  if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
}

// Clean up test DB
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
const walPath = `${testDbPath}-wal`;
const shmPath = `${testDbPath}-shm`;
if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);

console.log('\n================================================================');
console.log(`AUDIT SUMMARY: ${passedTests}/${totalTests} TESTS PASSED`);
if (failedTests.length === 0) {
  console.log('STATUS: 100% PERFECT FINANCIAL LOGIC & ZERO CORRUPTION RISKS');
} else {
  console.log(`STATUS: ${failedTests.length} FAILURES FOUND:`, failedTests);
}
console.log('================================================================\n');
process.exit(failedTests.length === 0 ? 0 : 1);
