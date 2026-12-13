import { Router, Response } from 'express';
import { db } from '../db';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import dayjs from 'dayjs';
import * as XLSX from 'xlsx';

const router = Router();
router.use(authMiddleware);

function getReportData(dateFrom: string, dateTo: string) {
  // Transactions summary
  const txSummary = db.prepare(`
    SELECT
      COUNT(*) as total_transactions,
      COALESCE(SUM(customer_amount), 0) as total_customer_amount,
      COALESCE(SUM(machine_amount), 0) as total_machine_amount,
      COALESCE(SUM(net_profit), 0) as total_net_profit
    FROM transactions
    WHERE status = 'active' AND date(transaction_date) >= date(?) AND date(transaction_date) <= date(?)
  `).get(dateFrom, dateTo) as any;

  // Per machine breakdown
  const byMachine = db.prepare(`
    SELECT m.name as machine_name, m.id as machine_id,
      COUNT(t.id) as transactions,
      COALESCE(SUM(t.customer_amount), 0) as customer_amount,
      COALESCE(SUM(t.machine_amount), 0) as machine_amount,
      COALESCE(SUM(t.net_profit), 0) as net_profit
    FROM machines m
    LEFT JOIN transactions t ON t.machine_id = m.id AND t.status = 'active'
      AND date(t.transaction_date) >= date(?) AND date(t.transaction_date) <= date(?)
    GROUP BY m.id, m.name ORDER BY m.id
  `).all(dateFrom, dateTo);

  // Per service breakdown
  const byService = db.prepare(`
    SELECT service_type,
      COUNT(*) as transactions,
      COALESCE(SUM(customer_amount), 0) as customer_amount,
      COALESCE(SUM(machine_amount), 0) as machine_amount,
      COALESCE(SUM(net_profit), 0) as net_profit
    FROM transactions
    WHERE status = 'active' AND date(transaction_date) >= date(?) AND date(transaction_date) <= date(?)
    GROUP BY service_type
    ORDER BY net_profit DESC
  `).all(dateFrom, dateTo);

  // Per payment method breakdown
  const byPaymentMethod = db.prepare(`
    SELECT
      COALESCE(payment_method, 'cash') as payment_method,
      COUNT(*) as transactions,
      COALESCE(SUM(customer_amount), 0) as customer_amount,
      COALESCE(SUM(machine_amount), 0) as machine_amount,
      COALESCE(SUM(net_profit), 0) as net_profit
    FROM transactions
    WHERE status = 'active' AND date(transaction_date) >= date(?) AND date(transaction_date) <= date(?)
    GROUP BY COALESCE(payment_method, 'cash')
  `).all(dateFrom, dateTo);

  // Multi-channel reconciliation (Cashbox physical drawer vs Electronic settlements)
  const channelReconciliation = db.prepare(`
    SELECT 
      channel,
      COALESCE(SUM(inflow), 0) as total_inflow,
      COALESCE(SUM(outflow), 0) as total_outflow,
      COALESCE(SUM(inflow - outflow), 0) as net_balance
    FROM (
      SELECT 
        COALESCE(payment_method, 'cash') as channel,
        customer_amount as inflow,
        0 as outflow
      FROM transactions
      WHERE status = 'active' AND date(transaction_date) >= date(?) AND date(transaction_date) <= date(?)
      
      UNION ALL
      
      SELECT 
        COALESCE(payment_method, 'cash') as channel,
        total_payment as inflow,
        0 as outflow
      FROM loan_payments
      WHERE date(payment_date) >= date(?) AND date(payment_date) <= date(?)
      
      UNION ALL
      
      SELECT 
        'cash' as channel,
        0 as inflow,
        original_amount as outflow
      FROM loans
      WHERE date(loan_start_date) >= date(?) AND date(loan_start_date) <= date(?)

      UNION ALL
      
      SELECT 
        'cash' as channel,
        0 as inflow,
        amount as outflow
      FROM expenses
      WHERE date(expense_date) >= date(?) AND date(expense_date) <= date(?)

      UNION ALL

      SELECT
        'cash' as channel,
        0 as inflow,
        amount as outflow
      FROM machine_replenishments
      WHERE source = 'cash' AND date(created_at) >= date(?) AND date(created_at) <= date(?)
    )
    GROUP BY channel
  `).all(dateFrom, dateTo, dateFrom, dateTo, dateFrom, dateTo, dateFrom, dateTo, dateFrom, dateTo);

  // Expenses in period
  const expenses = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total FROM expenses
    WHERE date(expense_date) >= date(?) AND date(expense_date) <= date(?)
  `).get(dateFrom, dateTo) as any;

  // Loans in period
  const newLoans = db.prepare(`
    SELECT COALESCE(SUM(original_amount), 0) as total FROM loans
    WHERE date(loan_start_date) >= date(?) AND date(loan_start_date) <= date(?)
  `).get(dateFrom, dateTo) as any;

  const loanPayments = db.prepare(`
    SELECT COALESCE(SUM(total_payment), 0) as total FROM loan_payments
    WHERE date(payment_date) >= date(?) AND date(payment_date) <= date(?)
  `).get(dateFrom, dateTo) as any;

  const totalOutstanding = db.prepare(`
    SELECT COALESCE(SUM(remaining_principal + accrued_fees), 0) as total FROM loans WHERE status = 'active'
  `).get() as any;

  const totalFees = db.prepare(`
    SELECT COALESCE(SUM(accrued_fees), 0) as total FROM loans WHERE status = 'active'
  `).get() as any;

  // Machine balances
  const machineBalances = db.prepare(`
    SELECT id, name, current_balance, opening_balance, total_withdrawn, total_profit, total_transactions
    FROM machines ORDER BY id
  `).all();

  // Cashbox summary in period
  const cashboxIn = (db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as s FROM cashbox
    WHERE type = 'in' AND date(entry_date) >= date(?) AND date(entry_date) <= date(?)
  `).get(dateFrom, dateTo) as any).s;

  const cashboxOut = (db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as s FROM cashbox
    WHERE type = 'out' AND date(entry_date) >= date(?) AND date(entry_date) <= date(?)
  `).get(dateFrom, dateTo) as any).s;

  // Wallet operations summary
  const walletOpsSummary = db.prepare(`
    SELECT
      COUNT(*) as total_operations,
      COALESCE(SUM(amount), 0) as total_amount,
      COALESCE(SUM(fee), 0) as total_fees
    FROM wallet_operations
    WHERE date(operation_date) >= date(?) AND date(operation_date) <= date(?)
  `).get(dateFrom, dateTo) as any;

  // Lifetime actual drawer balance
  const lifetimeIn = (db.prepare(`SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE type = 'in'`).get() as any).s;
  const lifetimeOut = (db.prepare(`SELECT COALESCE(SUM(amount),0) as s FROM cashbox WHERE type = 'out'`).get() as any).s;
  const currentDrawerBalance = lifetimeIn - lifetimeOut;

  // Total wallets balance
  const totalWalletsBalance = (db.prepare('SELECT COALESCE(SUM(balance), 0) as s FROM wallets').get() as any).s;

  // Total uncollected/deferred transactions (شكك مكن)
  const uncollectedTxTotal = (db.prepare("SELECT COALESCE(SUM(customer_amount), 0) as s FROM transactions WHERE is_collected = 0 AND status = 'active'").get() as any).s;

  const totalMachinesBalance = machineBalances.reduce((acc: number, m: any) => acc + (m.current_balance || 0), 0);
  const totalLiquidity = currentDrawerBalance + totalWalletsBalance + totalMachinesBalance;

  const netIncome = (txSummary.total_net_profit || 0) + (walletOpsSummary.total_fees || 0) - (expenses.total || 0);

  return {
    dateFrom,
    dateTo,
    transactions: txSummary,
    wallet_operations: walletOpsSummary,
    by_machine: byMachine,
    by_service: byService,
    by_payment_method: byPaymentMethod,
    channel_reconciliation: channelReconciliation,
    expenses: expenses.total,
    net_income: netIncome,
    new_loans: newLoans.total,
    loan_payments: loanPayments.total,
    total_outstanding: totalOutstanding.total,
    total_fees: totalFees.total,
    machine_balances: machineBalances,
    cashbox_in: cashboxIn,
    cashbox_out: cashboxOut,
    cashbox_balance: cashboxIn - cashboxOut,
    drawer_balance: currentDrawerBalance,
    wallets_balance: totalWalletsBalance,
    machines_balance: totalMachinesBalance,
    uncollected_tx_total: uncollectedTxTotal,
    total_liquidity: totalLiquidity
  };
}

router.get('/daily', (req: AuthRequest, res: Response) => {
  const date = (req.query.date as string) || dayjs().format('YYYY-MM-DD');
  res.json(getReportData(date, date));
});

router.get('/weekly', (req: AuthRequest, res: Response) => {
  const date = (req.query.date as string) || dayjs().format('YYYY-MM-DD');
  const start = dayjs(date).startOf('week').format('YYYY-MM-DD');
  const end = dayjs(date).endOf('week').format('YYYY-MM-DD');
  res.json(getReportData(start, end));
});

router.get('/monthly', (req: AuthRequest, res: Response) => {
  const month = (req.query.month as string) || dayjs().format('YYYY-MM');
  const start = dayjs(month + '-01').startOf('month').format('YYYY-MM-DD');
  const end = dayjs(month + '-01').endOf('month').format('YYYY-MM-DD');
  res.json(getReportData(start, end));
});

router.get('/custom', (req: AuthRequest, res: Response) => {
  const { date_from, date_to } = req.query;
  if (!date_from || !date_to) return res.status(400).json({ error: 'يجب تحديد تاريخ البداية والنهاية' });
  res.json(getReportData(date_from as string, date_to as string));
});

router.get('/dashboard', (req: AuthRequest, res: Response) => {
  const today = dayjs().format('YYYY-MM-DD');
  const data = getReportData(today, today);
  
  // Recent 10 transactions
  const recentTransactions = db.prepare(`
    SELECT t.*, m.name as machine_name FROM transactions t
    JOIN machines m ON t.machine_id = m.id
    WHERE t.status = 'active'
    ORDER BY t.transaction_date DESC LIMIT 10
  `).all();
  
  // 7-day chart data
  const chartData = db.prepare(`
    SELECT date(transaction_date) as date,
      COUNT(*) as transactions,
      COALESCE(SUM(customer_amount), 0) as revenue,
      COALESCE(SUM(net_profit), 0) as profit
    FROM transactions
    WHERE status = 'active' AND date(transaction_date) >= date('now', '-6 days', '+2 hours')
    GROUP BY date(transaction_date)
    ORDER BY date(transaction_date) ASC
  `).all();
  
  res.json({ ...data, recent_transactions: recentTransactions, chart_data: chartData });
});

// Export Excel report
router.get('/export-excel', (req: AuthRequest, res: Response) => {
  const dateFrom = (req.query.date_from as string) || dayjs().format('YYYY-MM-DD');
  const dateTo = (req.query.date_to as string) || dayjs().format('YYYY-MM-DD');

  const report = getReportData(dateFrom, dateTo);
  const transactions = db.prepare(`
    SELECT
      t.id as "رقم المعاملة",
      m.name as "الماكينة",
      t.service_type as "نوع الخدمة",
      COALESCE(t.payment_method, 'cash') as "طريقة الدفع",
      t.customer_amount as "المبلغ من العميل",
      t.machine_amount as "المبلغ المسحوب",
      t.net_profit as "صافي الربح",
      t.transaction_date as "التاريخ",
      t.notes as "ملاحظات"
    FROM transactions t
    JOIN machines m ON t.machine_id = m.id
    WHERE t.status = 'active' AND date(t.transaction_date) >= date(?) AND date(t.transaction_date) <= date(?)
    ORDER BY t.transaction_date DESC
  `).all(dateFrom, dateTo);

  const wb = XLSX.utils.book_new();
  
  // Transactions sheet
  const wsTx = XLSX.utils.json_to_sheet(transactions);
  XLSX.utils.book_append_sheet(wb, wsTx, 'المعاملات');

  // Channel Reconciliation sheet
  const channelRows = (report.channel_reconciliation || []).map((c: any) => ({
    "قناة الدفع / الحساب": c.channel === 'cash' ? 'الخزينة النقدية (كاش)' :
                           c.channel === 'vodafone_cash' ? 'فودافون كاش' :
                           c.channel === 'instapay' ? 'إنستاباي' :
                           c.channel === 'visa' ? 'فيزا / بنك' : c.channel,
    "إجمالي المقبوض (وارد)": c.total_inflow,
    "إجمالي المدفوع (صادر)": c.total_outflow,
    "صافي رصيد القناة": c.net_balance
  }));
  const wsChannels = XLSX.utils.json_to_sheet(channelRows);
  XLSX.utils.book_append_sheet(wb, wsChannels, 'تسوية قنوات الدفع');

  // Summary sheet
  const summaryRows = [
    { "البند": "الفترة من", "القيمة": dateFrom },
    { "البند": "الفترة إلى", "القيمة": dateTo },
    { "البند": "إجمالي المعاملات", "القيمة": report.transactions.total_transactions },
    { "البند": "إجمالي المدفوع من العملاء", "القيمة": report.transactions.total_customer_amount },
    { "البند": "إجمالي المسحوب من الماكينات", "القيمة": report.transactions.total_machine_amount },
    { "البند": "إجمالي أرباح العمليات", "القيمة": report.transactions.total_net_profit },
    { "البند": "إجمالي المصروفات", "القيمة": report.expenses },
    { "البند": "صافي الدخل النهائي", "القيمة": report.net_income },
    { "البند": "إجمالي السلف القائمة", "القيمة": report.total_outstanding }
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'الملخص المالي');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', `attachment; filename="report_${dateFrom}_to_${dateTo}.xlsx"`);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
});

export default router;
