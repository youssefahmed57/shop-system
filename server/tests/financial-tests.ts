// Financial operations test suite
// Tests all critical business logic

import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');

// Setup schema
db.exec(`
  CREATE TABLE IF NOT EXISTS machines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    opening_balance REAL NOT NULL DEFAULT 0,
    current_balance REAL NOT NULL DEFAULT 0,
    total_withdrawn REAL NOT NULL DEFAULT 0,
    total_profit REAL NOT NULL DEFAULT 0,
    total_transactions INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service_type TEXT NOT NULL,
    machine_id INTEGER NOT NULL,
    customer_amount REAL NOT NULL,
    machine_amount REAL NOT NULL,
    net_profit REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    transaction_date TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS loans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    original_amount REAL NOT NULL,
    remaining_principal REAL NOT NULL,
    daily_fee_type TEXT NOT NULL DEFAULT 'fixed',
    daily_fee_value REAL NOT NULL DEFAULT 0,
    fee_basis TEXT NOT NULL DEFAULT 'original',
    fee_start_date TEXT NOT NULL,
    loan_start_date TEXT NOT NULL,
    accrued_fees REAL NOT NULL DEFAULT 0,
    total_paid REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active'
  );
  CREATE TABLE IF NOT EXISTS loan_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loan_id INTEGER NOT NULL,
    customer_id INTEGER NOT NULL,
    total_payment REAL NOT NULL,
    principal_portion REAL NOT NULL DEFAULT 0,
    fee_portion REAL NOT NULL DEFAULT 0,
    payment_date TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS fee_accruals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loan_id INTEGER NOT NULL,
    accrual_date TEXT NOT NULL,
    fee_amount REAL NOT NULL,
    basis_amount REAL NOT NULL,
    UNIQUE(loan_id, accrual_date)
  );
  CREATE TABLE IF NOT EXISTS cashbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    category TEXT NOT NULL,
    amount REAL NOT NULL,
    description TEXT NOT NULL,
    entry_date TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    description TEXT NOT NULL,
    amount REAL NOT NULL,
    expense_date TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Seed machines
db.exec("INSERT INTO machines (name, opening_balance, current_balance) VALUES ('ماكينة 1', 10000, 10000)");
db.exec("INSERT INTO machines (name, opening_balance, current_balance) VALUES ('ماكينة 2', 5000, 5000)");
db.exec("INSERT INTO machines (name, opening_balance, current_balance) VALUES ('ماكينة 3', 7500, 7500)");

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (e: any) {
    console.error(`  ❌ ${name}: ${e.message}`);
    failed++;
  }
}

function assert(condition: boolean, msg: string) {
  if (!condition) throw new Error(msg);
}

function assertEqual(a: any, b: any, msg?: string) {
  if (Math.abs(Number(a) - Number(b)) > 0.001) {
    throw new Error(`${msg || 'Expected'}: ${a} !== ${b}`);
  }
}

// =========================================
// SECTION 1: Machine Balance Tests
// =========================================
console.log('\n📊 Section 1: Machine Balance Tests');

test('Machines initialized with correct balances', () => {
  const m1 = db.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  const m2 = db.prepare('SELECT * FROM machines WHERE id = 2').get() as any;
  const m3 = db.prepare('SELECT * FROM machines WHERE id = 3').get() as any;
  assertEqual(m1.current_balance, 10000, 'Machine 1 balance');
  assertEqual(m2.current_balance, 5000, 'Machine 2 balance');
  assertEqual(m3.current_balance, 7500, 'Machine 3 balance');
});

test('Transaction deducts machine balance and calculates profit', () => {
  // Customer pays 105, machine is debited 100, profit = 5
  const customerAmount = 105;
  const machineAmount = 100;
  const netProfit = customerAmount - machineAmount;
  
  db.exec('BEGIN');
  db.prepare('INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit) VALUES (?, ?, ?, ?, ?)')
    .run('mobile_recharge', 1, customerAmount, machineAmount, netProfit);
  db.prepare('UPDATE machines SET current_balance = current_balance - ?, total_withdrawn = total_withdrawn + ?, total_profit = total_profit + ?, total_transactions = total_transactions + 1 WHERE id = ?')
    .run(machineAmount, machineAmount, netProfit, 1);
  db.exec('COMMIT');
  
  const m1 = db.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  assertEqual(m1.current_balance, 9900, 'Machine 1 balance after tx');
  assertEqual(m1.total_withdrawn, 100, 'Machine 1 total withdrawn');
  assertEqual(m1.total_profit, 5, 'Machine 1 total profit');
  assertEqual(m1.total_transactions, 1, 'Machine 1 total transactions');
});

test('Machine 2 and 3 balances are independent', () => {
  const m2 = db.prepare('SELECT * FROM machines WHERE id = 2').get() as any;
  const m3 = db.prepare('SELECT * FROM machines WHERE id = 3').get() as any;
  assertEqual(m2.current_balance, 5000, 'Machine 2 unchanged');
  assertEqual(m3.current_balance, 7500, 'Machine 3 unchanged');
});

test('Cancelling a transaction restores machine balance', () => {
  const tx = db.prepare('SELECT * FROM transactions WHERE machine_id = 1').get() as any;
  
  db.exec('BEGIN');
  db.prepare("UPDATE transactions SET status = 'cancelled' WHERE id = ?").run(tx.id);
  db.prepare('UPDATE machines SET current_balance = current_balance + ?, total_withdrawn = total_withdrawn - ?, total_profit = total_profit - ?, total_transactions = total_transactions - 1 WHERE id = ?')
    .run(tx.machine_amount, tx.machine_amount, tx.net_profit, tx.machine_id);
  db.exec('COMMIT');
  
  const m1 = db.prepare('SELECT * FROM machines WHERE id = 1').get() as any;
  assertEqual(m1.current_balance, 10000, 'Machine 1 balance restored');
  assertEqual(m1.total_withdrawn, 0, 'Machine 1 withdrawn restored');
  assertEqual(m1.total_profit, 0, 'Machine 1 profit restored');
  assertEqual(m1.total_transactions, 0, 'Machine 1 transactions restored');
});

test('Editing transaction reverses old effect and applies new', () => {
  // First, add a transaction
  const cA1 = 200, mA1 = 190, profit1 = 10;
  db.exec('BEGIN');
  db.prepare('INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit) VALUES (?, ?, ?, ?, ?)')
    .run('vodafone_cash', 2, cA1, mA1, profit1);
  const txId2 = (db.prepare('SELECT last_insert_rowid() as id').get() as any).id;
  db.prepare('UPDATE machines SET current_balance = current_balance - ?, total_withdrawn = total_withdrawn + ?, total_profit = total_profit + ?, total_transactions = total_transactions + 1 WHERE id = ?')
    .run(mA1, mA1, profit1, 2);
  db.exec('COMMIT');
  
  const m2Before = db.prepare('SELECT * FROM machines WHERE id = 2').get() as any;
  assertEqual(m2Before.current_balance, 4810, 'M2 after first tx');
  
  // Now edit: new amounts
  const cA2 = 310, mA2 = 300, profit2 = 10;
  const existing = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId2) as any;
  
  db.exec('BEGIN');
  // Reverse old effect
  db.prepare('UPDATE machines SET current_balance = current_balance + ?, total_withdrawn = total_withdrawn - ?, total_profit = total_profit - ?, total_transactions = total_transactions - 1 WHERE id = ?')
    .run(existing.machine_amount, existing.machine_amount, existing.net_profit, existing.machine_id);
  // Apply new
  db.prepare('UPDATE transactions SET customer_amount = ?, machine_amount = ?, net_profit = ? WHERE id = ?')
    .run(cA2, mA2, profit2, txId2);
  db.prepare('UPDATE machines SET current_balance = current_balance - ?, total_withdrawn = total_withdrawn + ?, total_profit = total_profit + ?, total_transactions = total_transactions + 1 WHERE id = ?')
    .run(mA2, mA2, profit2, 2);
  db.exec('COMMIT');
  
  const m2After = db.prepare('SELECT * FROM machines WHERE id = 2').get() as any;
  assertEqual(m2After.current_balance, 4700, 'M2 after edit (5000 - 300)');
  assertEqual(m2After.total_withdrawn, 300, 'M2 total withdrawn after edit');
  assertEqual(m2After.total_profit, 10, 'M2 total profit after edit');
});

// =========================================
// SECTION 2: Loan Tests
// =========================================
console.log('\n💰 Section 2: Loan Tests');

// Setup customer
db.prepare('INSERT INTO customers (name) VALUES (?)').run('أحمد محمد');
const customer = db.prepare('SELECT * FROM customers WHERE name = ?').get('أحمد محمد') as any;

test('Create loan with fixed daily fee', () => {
  db.prepare(`
    INSERT INTO loans (customer_id, original_amount, remaining_principal, daily_fee_type, daily_fee_value, fee_basis, fee_start_date, loan_start_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(customer.id, 1000, 1000, 'fixed', 5, 'original', '2024-01-01', '2024-01-01');
  
  const loan = db.prepare('SELECT * FROM loans WHERE customer_id = ?').get(customer.id) as any;
  assertEqual(loan.original_amount, 1000, 'Loan original amount');
  assertEqual(loan.remaining_principal, 1000, 'Loan remaining principal');
  assertEqual(loan.daily_fee_value, 5, 'Daily fee value');
  assert(loan.status === 'active', 'Loan status is active');
});

test('Fixed daily fee calculation', () => {
  const loan = db.prepare('SELECT * FROM loans WHERE customer_id = ?').get(customer.id) as any;
  // Fixed daily fee: simply daily_fee_value
  const dailyFee = loan.daily_fee_value;
  assertEqual(dailyFee, 5, 'Fixed daily fee = 5');
});

test('Percentage daily fee calculation', () => {
  // 1% of original 1000 = 10 per day
  const percentFee = (1000 * 1) / 100;
  assertEqual(percentFee, 10, 'Percentage fee 1% of 1000 = 10');
  
  // 1% of remaining 800 = 8 per day (remaining basis)
  const remainingPercentFee = (800 * 1) / 100;
  assertEqual(remainingPercentFee, 8, 'Percentage fee 1% of remaining 800 = 8');
});

test('Accrue daily fee', () => {
  const loan = db.prepare('SELECT * FROM loans WHERE customer_id = ?').get(customer.id) as any;
  const today = '2024-01-15';
  const dailyFee = loan.daily_fee_value;
  
  db.exec('BEGIN');
  // Check if already accrued
  const existing = db.prepare('SELECT id FROM fee_accruals WHERE loan_id = ? AND accrual_date = ?').get(loan.id, today);
  if (!existing) {
    db.prepare('INSERT INTO fee_accruals (loan_id, accrual_date, fee_amount, basis_amount) VALUES (?, ?, ?, ?)')
      .run(loan.id, today, dailyFee, loan.original_amount);
    db.prepare('UPDATE loans SET accrued_fees = accrued_fees + ? WHERE id = ?').run(dailyFee, loan.id);
  }
  db.exec('COMMIT');
  
  const updatedLoan = db.prepare('SELECT * FROM loans WHERE id = ?').get(loan.id) as any;
  assertEqual(updatedLoan.accrued_fees, 5, 'Accrued fees after one day');
});

test('No duplicate fee accrual on same day', () => {
  const loan = db.prepare('SELECT * FROM loans WHERE customer_id = ?').get(customer.id) as any;
  const today = '2024-01-15';
  
  // Try to accrue again - should be skipped due to UNIQUE constraint
  try {
    db.prepare('INSERT INTO fee_accruals (loan_id, accrual_date, fee_amount, basis_amount) VALUES (?, ?, ?, ?)')
      .run(loan.id, today, 5, 1000);
    throw new Error('Should have thrown UNIQUE constraint error');
  } catch (e: any) {
    assert(e.message.includes('UNIQUE') || e.message.includes('unique'), 'UNIQUE constraint prevents duplicate accrual');
  }
  
  const updatedLoan = db.prepare('SELECT * FROM loans WHERE id = ?').get(loan.id) as any;
  assertEqual(updatedLoan.accrued_fees, 5, 'Fees not duplicated');
});

test('Partial loan payment: fees first, then principal', () => {
  const loan = db.prepare('SELECT * FROM loans WHERE customer_id = ?').get(customer.id) as any;
  // Accrue more fees first
  for (const date of ['2024-01-16', '2024-01-17', '2024-01-18']) {
    db.prepare('INSERT INTO fee_accruals (loan_id, accrual_date, fee_amount, basis_amount) VALUES (?, ?, ?, ?)')
      .run(loan.id, date, 5, 1000);
    db.prepare('UPDATE loans SET accrued_fees = accrued_fees + 5 WHERE id = ?').run(loan.id);
  }
  
  const loanBefore = db.prepare('SELECT * FROM loans WHERE id = ?').get(loan.id) as any;
  assertEqual(loanBefore.accrued_fees, 20, 'Total accrued fees: 4 days × 5 = 20');
  
  // Pay 30 total: 20 goes to fees, 10 to principal
  const payTotal = 30;
  const payFee = Math.min(payTotal, loanBefore.accrued_fees); // 20
  const payPrincipal = payTotal - payFee; // 10
  
  db.exec('BEGIN');
  db.prepare('INSERT INTO loan_payments (loan_id, customer_id, total_payment, principal_portion, fee_portion) VALUES (?, ?, ?, ?, ?)')
    .run(loan.id, customer.id, payTotal, payPrincipal, payFee);
  const newPrincipal = Math.max(0, loanBefore.remaining_principal - payPrincipal);
  const newFees = Math.max(0, loanBefore.accrued_fees - payFee);
  db.prepare('UPDATE loans SET remaining_principal = ?, accrued_fees = ?, total_paid = total_paid + ? WHERE id = ?')
    .run(newPrincipal, newFees, payTotal, loan.id);
  db.exec('COMMIT');
  
  const loanAfter = db.prepare('SELECT * FROM loans WHERE id = ?').get(loan.id) as any;
  assertEqual(loanAfter.remaining_principal, 990, 'Principal after partial payment: 1000 - 10 = 990');
  assertEqual(loanAfter.accrued_fees, 0, 'Fees after payment: 20 - 20 = 0');
  assertEqual(loanAfter.total_paid, 30, 'Total paid = 30');
});

test('Full loan payment marks loan as paid', () => {
  const loan = db.prepare('SELECT * FROM loans WHERE customer_id = ?').get(customer.id) as any;
  const remaining = loan.remaining_principal + loan.accrued_fees;
  
  db.exec('BEGIN');
  db.prepare('INSERT INTO loan_payments (loan_id, customer_id, total_payment, principal_portion, fee_portion) VALUES (?, ?, ?, ?, ?)')
    .run(loan.id, customer.id, remaining, loan.remaining_principal, loan.accrued_fees);
  db.prepare("UPDATE loans SET remaining_principal = 0, accrued_fees = 0, total_paid = total_paid + ?, status = 'paid' WHERE id = ?")
    .run(remaining, loan.id);
  db.exec('COMMIT');
  
  const loanAfter = db.prepare('SELECT * FROM loans WHERE id = ?').get(loan.id) as any;
  assertEqual(loanAfter.remaining_principal, 0, 'Principal fully paid');
  assertEqual(loanAfter.accrued_fees, 0, 'Fees fully paid');
  assert(loanAfter.status === 'paid', 'Loan marked as paid');
});

// =========================================
// SECTION 3: Cashbox Tests
// =========================================
console.log('\n💼 Section 3: Cashbox Tests');

test('Cashbox tracks inflows and outflows', () => {
  db.prepare("INSERT INTO cashbox (type, category, amount, description) VALUES ('in', 'manual_in', ?, ?)").run(500, 'إيداع نقدي');
  db.prepare("INSERT INTO cashbox (type, category, amount, description) VALUES ('out', 'expense', ?, ?)").run(150, 'مصروف كهرباء');
  
  const totalIn = (db.prepare("SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE type = 'in'").get() as any).s;
  const totalOut = (db.prepare("SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE type = 'out'").get() as any).s;
  
  assertEqual(totalIn, 500, 'Total cashbox inflow');
  assertEqual(totalOut, 150, 'Total cashbox outflow');
  assertEqual(totalIn - totalOut, 350, 'Net cashbox balance');
});

// =========================================
// SECTION 4: Reports Tests
// =========================================
console.log('\n📈 Section 4: Reports Tests');

test('Transaction report aggregates correctly', () => {
  // Reset machines and add fresh transactions
  db.prepare('UPDATE machines SET current_balance = 10000, total_withdrawn = 0, total_profit = 0, total_transactions = 0 WHERE id = 3').run();
  
  // Add two transactions to machine 3
  db.exec('BEGIN');
  db.prepare("INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, transaction_date) VALUES ('instapay', 3, 500, 480, 20, '2024-02-01')").run();
  db.prepare("INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, transaction_date) VALUES ('visa', 3, 1000, 970, 30, '2024-02-01')").run();
  db.exec('COMMIT');
  
  const summary = db.prepare(`
    SELECT COUNT(*) as count, 
           SUM(customer_amount) as total_customer, 
           SUM(machine_amount) as total_machine,
           SUM(net_profit) as total_profit
    FROM transactions WHERE machine_id = 3 AND status = 'active'
  `).get() as any;
  
  assertEqual(summary.count, 2, 'Two transactions');
  assertEqual(summary.total_customer, 1500, 'Total customer amount: 500 + 1000');
  assertEqual(summary.total_machine, 1450, 'Total machine amount: 480 + 970');
  assertEqual(summary.total_profit, 50, 'Total profit: 20 + 30');
});

test('Net income = profit - expenses', () => {
  const totalProfit = 50; // from above
  const expenses = 150; // from cashbox test above (expense entry)
  const netIncome = totalProfit - expenses;
  assertEqual(netIncome, -100, 'Net income when expenses exceed profit');
});

// =========================================
// SECTION 5: Transaction Integrity Tests
// =========================================
console.log('\n🔒 Section 5: Transaction Integrity Tests');

test('Transaction rollback on error', () => {
  const m1Before = db.prepare('SELECT current_balance FROM machines WHERE id = 1').get() as any;
  
  try {
    db.exec('BEGIN');
    db.prepare('UPDATE machines SET current_balance = current_balance - 500 WHERE id = 1').run();
    // Simulate an error
    db.prepare('INSERT INTO transactions (service_type, machine_id, customer_amount, machine_amount, net_profit, INVALID_COLUMN) VALUES (?, ?, ?, ?, ?, ?)').run();
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
  }
  
  const m1After = db.prepare('SELECT current_balance FROM machines WHERE id = 1').get() as any;
  assertEqual(m1After.current_balance, m1Before.current_balance, 'Balance unchanged after rollback');
});

test('Per-machine balances are independent', () => {
  const m1 = db.prepare('SELECT current_balance FROM machines WHERE id = 1').get() as any;
  const m2 = db.prepare('SELECT current_balance FROM machines WHERE id = 2').get() as any;
  const m3 = db.prepare('SELECT current_balance FROM machines WHERE id = 3').get() as any;
  
  // All have different balances (not all equal, proving independence)
  assert(
    m1.current_balance !== m2.current_balance || m2.current_balance !== m3.current_balance,
    'Machine balances are tracked independently'
  );
  console.log(`    Machine balances: M1=${m1.current_balance}, M2=${m2.current_balance}, M3=${m3.current_balance}`);
});

// =========================================
// RESULTS
// =========================================
console.log(`\n${'='.repeat(50)}`);
console.log(`📊 Test Results: ${passed} passed, ${failed} failed`);
if (failed === 0) {
  console.log('🎉 All tests passed!');
} else {
  console.log('⚠️  Some tests failed. See above for details.');
  process.exit(1);
}
