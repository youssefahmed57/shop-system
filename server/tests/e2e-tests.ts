// Comprehensive End-to-End API and Financial Verification Tests
process.env.NODE_ENV = 'test';
import app from './src/index';
import http from 'http';
import fs from 'fs';
import path from 'path';

let server: http.Server;
const PORT = 3099;
const BASE_URL = `http://localhost:${PORT}/api`;
let authToken = '';

let totalPassed = 0;
let totalFailed = 0;

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`Assertion Failed: ${msg}`);
  }
}

function assertClose(a: number, b: number, msg: string) {
  if (Math.abs(Number(a) - Number(b)) > 0.01) {
    throw new Error(`Assertion Failed: ${msg} (expected ~${b}, got ${a})`);
  }
}

async function request(path: string, options: { method?: string; body?: any; headers?: Record<string, string> } = {}) {
  const url = `${BASE_URL}${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    return { status: res.status, data, headers: res.headers };
  } else {
    const text = await res.text();
    return { status: res.status, text, headers: res.headers };
  }
}

async function runTest(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  ✅ ${name}`);
    totalPassed++;
  } catch (err: any) {
    console.error(`  ❌ ${name}: ${err.message}`);
    totalFailed++;
  }
}

async function start() {
  console.log('🚀 Starting Test Suite...\n');
  server = app.listen(PORT);

  // Wait a moment for server to listen
  await new Promise(r => setTimeout(r, 500));

  try {
    // ============================================
    // 1. Health & Authentication
    // ============================================
    console.log('📌 1. Health & Authentication:');
    await runTest('Health Check returns ok', async () => {
      const res = await request('/health');
      assert(res.status === 200, 'Status should be 200');
      assert(res.data.status === 'ok', 'Status should be ok');
    });

    await runTest('Login with default credentials (admin / admin123)', async () => {
      const res = await request('/auth/login', {
        method: 'POST',
        body: { username: 'admin', password: 'admin123' }
      });
      assert(res.status === 200, 'Login status 200');
      assert(!!res.data.token, 'Token must be returned');
      assert(res.data.user.username === 'admin', 'User is admin');
      authToken = res.data.token;
    });

    await runTest('Get profile via /auth/me with Bearer token', async () => {
      const res = await request('/auth/me');
      assert(res.status === 200, 'Me status 200');
      assert(res.data.user.username === 'admin', 'Username is admin');
    });

    // ============================================
    // 2. Machine Management & Independent Balances
    // ============================================
    console.log('\n📌 2. Machine Management & Independent Balances:');
    let machine1: any;
    let machine2: any;
    let machine3: any;

    await runTest('Fetch all machines and verify 3 default machines exist', async () => {
      const res = await request('/machines');
      assert(res.status === 200, 'Status 200');
      assert(Array.isArray(res.data), 'Machines is array');
      assert(res.data.length >= 3, 'At least 3 machines');
      machine1 = res.data[0];
      machine2 = res.data[1];
      machine3 = res.data[2];
    });

    const todayStr = new Date().toISOString().substring(0, 10);

    // Reset Machine 1 for clean testing
    await runTest('Configure Machine 1 opening balance = 10,000 EGP', async () => {
      // Clear prior test transactions for machine 1 to ensure deterministic baseline
      const { db } = await import('./src/db');
      db.prepare('DELETE FROM transactions WHERE machine_id = ?').run(machine1.id);
      db.prepare('DELETE FROM machine_replenishments WHERE machine_id = ?').run(machine1.id);
      db.prepare('UPDATE machines SET current_balance = 10000, opening_balance = 10000, total_withdrawn = 0, total_profit = 0, total_transactions = 0 WHERE id = ?').run(machine1.id);

      const res = await request(`/machines/${machine1.id}`);
      assert(res.status === 200, 'Fetch status 200');
      assertClose(res.data.machine.current_balance, 10000, 'Machine 1 balance = 10000');
      machine1 = res.data.machine;
    });

    await runTest('Replenish Machine 2 with 5,000 EGP and verify Cashbox deduction', async () => {
      const m2Before = (await request(`/machines/${machine2.id}`)).data;
      const res = await request(`/machines/${machine2.id}/replenish`, {
        method: 'POST',
        body: { amount: 5000, notes: 'شحن رصيد تجريبي' }
      });
      assert(res.status === 200, 'Replenish status 200');
      assertClose(res.data.machine.current_balance, m2Before.current_balance + 5000, 'M2 balance increased by 5000');

      // Check Cashbox
      const cashbox = await request('/cashbox?category=machine_replenishment&limit=1');
      assert(cashbox.data.entries.length > 0, 'Cashbox entry created');
      assert(cashbox.data.entries[0].type === 'out', 'Cashbox type is out');
      assertClose(cashbox.data.entries[0].amount, 5000, 'Cashbox amount is 5000');
    });

    // ============================================
    // 3. Transactions & Financial Scenarios
    // ============================================
    console.log('\n📌 3. Financial Logic & Transactions:');
    let testTx: any;

    await runTest('Scenario: Customer payment 100 EGP, Machine withdrawal 98 EGP -> Profit 2 EGP, Machine 1 balance = 9,902 EGP', async () => {
      // Reset M1 current balance to 10,000 for exact test
      const { db } = await import('./src/db');
      db.prepare('DELETE FROM transactions WHERE machine_id = ?').run(machine1.id);
      db.prepare('DELETE FROM machine_replenishments WHERE machine_id = ?').run(machine1.id);
      db.prepare('UPDATE machines SET current_balance = 10000, opening_balance = 10000, total_withdrawn = 0, total_profit = 0, total_transactions = 0 WHERE id = ?').run(machine1.id);

      const res = await request('/transactions', {
        method: 'POST',
        body: {
          machine_id: machine1.id,
          service_type: 'mobile_recharge',
          customer_amount: 100,
          machine_amount: 98,
          notes: 'معاملة اختبارية 100-98'
        }
      });

      assert(res.status === 201, 'Created status 201');
      testTx = res.data;
      assertClose(testTx.customer_amount, 100, 'Customer amount 100');
      assertClose(testTx.machine_amount, 98, 'Machine amount 98');
      assertClose(testTx.net_profit, 2, 'Expected profit 2 EGP');

      // Verify Machine 1 balance is exactly 9,902
      const m1Updated = (await request(`/machines/${machine1.id}`)).data.machine;
      assertClose(m1Updated.current_balance, 9902, 'Expected machine balance 9,902 EGP');
    });

    await runTest('Editing transaction: change to 200 customer / 190 machine -> profit 10, M1 balance = 9,810 EGP', async () => {
      const res = await request(`/transactions/${testTx.id}`, {
        method: 'PUT',
        body: {
          customer_amount: 200,
          machine_amount: 190
        }
      });
      assert(res.status === 200, 'Status 200');
      assertClose(res.data.net_profit, 10, 'New profit 10 EGP');

      const m1Updated = (await request(`/machines/${machine1.id}`)).data.machine;
      assertClose(m1Updated.current_balance, 9810, 'Expected machine balance 9,810 EGP (10000 - 190)');
    });

    await runTest('Cancelling transaction: restores Machine 1 balance to 10,000 EGP and profit reversed', async () => {
      const res = await request(`/transactions/${testTx.id}/cancel`, {
        method: 'POST',
        body: { reason: 'إلغاء اختباري' }
      });
      assert(res.status === 200, 'Cancel status 200');

      const m1Updated = (await request(`/machines/${machine1.id}`)).data.machine;
      assertClose(m1Updated.current_balance, 10000, 'Machine balance fully restored to 10,000 EGP');
    });

    // ============================================
    // 4. Customers & Loans Calculations
    // ============================================
    console.log('\n📌 4. Customers & Loans Calculations:');
    let customerA: any;
    let customerB: any;
    let loanA: any;
    let loanB: any;

    await runTest('Create Customer A and Customer B', async () => {
      const resA = await request('/customers', {
        method: 'POST',
        body: { name: 'محمد علي الحجازي', phone: '01011112222', notes: 'عميل سلف 1' }
      });
      assert(resA.status === 201, 'Cust A created');
      customerA = resA.data;

      const resB = await request('/customers', {
        method: 'POST',
        body: { name: 'محمود عبد الرحمن', phone: '01122223333', notes: 'عميل سلف 2' }
      });
      assert(resB.status === 201, 'Cust B created');
      customerB = resB.data;
    });

    await runTest('Loan 1: Customer A, 1,000 EGP, Fixed fee 10 EGP/day', async () => {
      const res = await request('/loans', {
        method: 'POST',
        body: {
          customer_id: customerA.id,
          original_amount: 1000,
          daily_fee_type: 'fixed',
          daily_fee_value: 10,
          fee_basis: 'original',
          fee_start_date: todayStr,
          loan_start_date: todayStr,
          notes: 'سلفة ثابتة 10 ج.م يومياً'
        }
      });
      assert(res.status === 201, 'Loan A created');
      loanA = res.data;
      assertClose(loanA.remaining_principal, 1000, 'Remaining principal 1000');
    });

    await runTest('Loan 2: Customer B, 2,000 EGP, Percentage fee 1%/day on remaining basis', async () => {
      const res = await request('/loans', {
        method: 'POST',
        body: {
          customer_id: customerB.id,
          original_amount: 2000,
          daily_fee_type: 'percentage',
          daily_fee_value: 1, // 1%
          fee_basis: 'remaining',
          fee_start_date: todayStr,
          loan_start_date: todayStr,
          notes: 'سلفة نسبة 1% يومياً على المتبقي'
        }
      });
      assert(res.status === 201, 'Loan B created');
      loanB = res.data;
    });

    await runTest('Trigger daily fee accrual via /loans/accrue-fees', async () => {
      const res = await request('/loans/accrue-fees', { method: 'POST' });
      assert(res.status === 200, 'Accrue status 200');
      assert(res.data.accrued_count >= 2, 'Accrued for at least both loans');

      // Check Loan A accrued fee = 10 EGP
      const checkA = (await request(`/loans/${loanA.id}`)).data.loan;
      assertClose(checkA.accrued_fees, 10, 'Loan A has 10 EGP accrued fee');

      // Check Loan B accrued fee = 1% of 2000 = 20 EGP
      const checkB = (await request(`/loans/${loanB.id}`)).data.loan;
      assertClose(checkB.accrued_fees, 20, 'Loan B has 20 EGP accrued fee');
    });

    await runTest('Prevent duplicate fee accruals on same day', async () => {
      const res = await request('/loans/accrue-fees', { method: 'POST' });
      assert(res.status === 200, 'Accrue status 200');
      assert(res.data.accrued_count === 0, 'No duplicate accruals on same day');
    });

    await runTest('Partial payment on Loan A: Pay 110 EGP (10 fee + 100 principal) -> remaining principal 900 EGP, fees 0', async () => {
      const res = await request(`/loans/${loanA.id}/pay`, {
        method: 'POST',
        body: { total_payment: 110 }
      });
      assert(res.status === 200, 'Payment status 200');
      assertClose(res.data.accrued_fees, 0, 'Fees fully cleared');
      assertClose(res.data.remaining_principal, 900, 'Remaining principal is 900 EGP');
      assert(res.data.status === 'active', 'Loan remains active');
    });

    await runTest('Full payment on Loan A: Pay remaining 900 EGP -> status becomes "paid"', async () => {
      const res = await request(`/loans/${loanA.id}/pay`, {
        method: 'POST',
        body: { total_payment: 900 }
      });
      assert(res.status === 200, 'Payment status 200');
      assertClose(res.data.remaining_principal, 0, 'Principal is 0');
      assertClose(res.data.accrued_fees, 0, 'Fees 0');
      assert(res.data.status === 'paid', 'Status is paid');
    });

    // ============================================
    // 5. Cashbox Reconciliation
    // ============================================
    console.log('\n📌 5. Cashbox & Reconciliation:');
    await runTest('Cashbox entries retrieval and drawer balance calculation', async () => {
      const res = await request('/cashbox');
      assert(res.status === 200, 'Status 200');
      assert(typeof res.data.drawerBalance === 'number', 'drawerBalance is a number');
    });

    await runTest('Cashbox reconciliation endpoint (/cashbox/reconcile)', async () => {
      // Physical count of cash in drawer: 10,000 EGP
      const actualCount = 10000;

      const res = await request('/cashbox/reconcile', {
        method: 'POST',
        body: { actual_amount: actualCount, notes: 'جرد تجريبي لاختبار التسوية' }
      });

      assert(res.status === 200, 'Reconcile status 200');
      assert(res.data.success === true, 'Success is true');

      // Verify drawer balance is now exactly actualCount
      const newDrawer = (await request('/cashbox')).data.drawerBalance;
      assertClose(newDrawer, actualCount, 'Drawer balance updated to physical count');
    });

    // ============================================
    // 6. Expenses Management
    // ============================================
    console.log('\n📌 6. Expenses Management:');
    let expenseId: number;
    await runTest('Add expense of 150 EGP and verify Cashbox deduction', async () => {
      const res = await request('/expenses', {
        method: 'POST',
        body: {
          description: 'فاتورة صيانة وطباعة',
          amount: 150,
          category: 'maintenance'
        }
      });
      assert(res.status === 201, 'Expense created');
      expenseId = res.data.id;
      assertClose(res.data.amount, 150, 'Amount 150');

      // Verify cashbox has this expense
      const cb = await request('/cashbox?category=expense&limit=1');
      assert(cb.data.entries.length > 0, 'Cashbox has expense entry');
      assert(cb.data.entries[0].type === 'out', 'Cashbox type is out');
    });

    // ============================================
    // 7. Reports & Analytics
    // ============================================
    console.log('\n📌 7. Reports & Analytics:');
    await runTest('Daily report endpoint', async () => {
      const res = await request('/reports/daily');
      assert(res.status === 200, 'Daily report status 200');
      assert(res.data.transactions !== undefined, 'Has transactions');
      assert(Array.isArray(res.data.by_machine), 'Has by_machine array');
    });

    await runTest('Weekly report endpoint', async () => {
      const res = await request('/reports/weekly');
      assert(res.status === 200, 'Weekly report status 200');
    });

    await runTest('Monthly report endpoint', async () => {
      const res = await request('/reports/monthly');
      assert(res.status === 200, 'Monthly report status 200');
    });

    await runTest('Custom range report endpoint', async () => {
      const res = await request('/reports/custom?date_from=2026-01-01&date_to=2026-12-31');
      assert(res.status === 200, 'Custom report status 200');
      assert(res.data.transactions.total_transactions >= 0, 'Valid transactions count');
    });

    await runTest('Dashboard summary endpoint', async () => {
      const res = await request('/reports/dashboard');
      assert(res.status === 200, 'Dashboard status 200');
      assert(Array.isArray(res.data.machine_balances), 'Has machine_balances');
    });

    await runTest('Excel Export endpoint (/reports/export-excel)', async () => {
      const res = await request('/reports/export-excel?date_from=2026-01-01&date_to=2026-12-31');
      assert(res.status === 200, 'Export status 200');
      assert(res.headers.get('content-type')?.includes('spreadsheetml'), 'Excel content type');
    });

    // ============================================
    // 8. Database Backup & Restore
    // ============================================
    console.log('\n📌 8. Database Backup & Restore:');
    let backupBuffer: Buffer;

    await runTest('Download database backup (/settings/backup)', async () => {
      const url = `${BASE_URL}/settings/backup`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      assert(res.status === 200, 'Backup status 200');
      const arrayBuffer = await res.arrayBuffer();
      backupBuffer = Buffer.from(arrayBuffer);
      assert(backupBuffer.length > 0, 'Backup buffer has bytes');
    });

    await runTest('Restore database backup (/settings/restore)', async () => {
      const base64 = backupBuffer.toString('base64');
      const res = await request('/settings/restore', {
        method: 'POST',
        body: { backup_base64: base64 }
      });
      assert(res.status === 200, 'Restore status 200');
      assert(res.data.success === true, 'Restore success true');

      // Verify database still operates after hot restore
      const checkMachines = await request('/machines');
      assert(checkMachines.status === 200, 'Machines query works after restore');
      assert(checkMachines.data.length >= 3, 'Machines intact');
    });

  } finally {
    server.close();
  }

  console.log(`\n${'='.repeat(50)}`);
  console.log(`🏁 Complete Verification Summary:`);
  console.log(`   Passed: ${totalPassed}`);
  console.log(`   Failed: ${totalFailed}`);
  if (totalFailed === 0) {
    console.log(`🎉 ALL ${totalPassed} E2E & FINANCIAL TESTS PASSED PERFECTLY!\n`);
    process.exit(0);
  } else {
    console.error(`⚠️ ${totalFailed} tests failed.\n`);
    process.exit(1);
  }
}

start().catch(err => {
  console.error('Fatal test error:', err);
  if (server) server.close();
  process.exit(1);
});
