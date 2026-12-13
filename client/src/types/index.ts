export interface User {
  id: number;
  username: string;
  full_name: string;
  created_at?: string;
}

export interface Machine {
  id: number;
  name: string;
  opening_balance: number;
  current_balance: number;
  total_withdrawn: number;
  total_profit: number;
  total_transactions: number;
  total_replenishments?: number;
  created_at: string;
  updated_at: string;
}

export interface MachineReplenishment {
  id: number;
  machine_id: number;
  amount: number;
  notes?: string;
  created_at: string;
  created_by?: number;
}

export interface MachineAudit {
  id: number;
  machine_id: number;
  field_changed: string;
  old_value?: string;
  new_value?: string;
  changed_by?: number;
  changed_by_name?: string;
  changed_at: string;
}

export type ServiceType =
  | 'mobile_recharge'
  | 'vodafone_cash'
  | 'instapay'
  | 'visa'
  | 'electricity'
  | 'water'
  | 'gas'
  | 'other';

export type PaymentMethod =
  | 'cash'
  | 'vodafone_cash'
  | 'instapay'
  | 'visa'
  | 'other';

export interface Transaction {
  id: number;
  service_type: ServiceType;
  machine_id: number;
  machine_name?: string;
  customer_amount: number;
  machine_amount: number;
  net_profit: number;
  payment_method?: PaymentMethod;
  notes?: string;
  status: 'active' | 'cancelled';
  cancel_reason?: string;
  cancelled_at?: string;
  cancelled_by?: number;
  transaction_date: string;
  created_at: string;
  created_by?: number;
  created_by_name?: string;
  is_collected?: number;
  debtor_name?: string;
  collected_at?: string;
  wallet_id?: number;
  wallet_name?: string;
  wallet_phone?: string;
}

export interface Wallet {
  id: number;
  type: 'vodafone_cash' | 'instapay';
  name: string;
  phone_or_handle: string;
  balance: number;
  notes?: string;
  created_at?: string;
}

export type WalletOpType = 'cash_out' | 'cash_in' | 'wallet_to_wallet' | 'drawer_transfer' | 'machine_cash_out';

export interface WalletOperation {
  id: number;
  op_type: WalletOpType;
  from_wallet_id?: number;
  to_wallet_id?: number;
  from_wallet_name?: string;
  from_wallet_phone?: string;
  from_wallet_type?: 'vodafone_cash' | 'instapay';
  to_wallet_name?: string;
  to_wallet_phone?: string;
  to_wallet_type?: 'vodafone_cash' | 'instapay';
  amount: number;
  fee: number;
  net_amount: number;
  client_name?: string;
  client_phone?: string;
  notes?: string;
  operation_date: string;
  created_at: string;
  created_by?: number;
  created_by_name?: string;
}

export interface Customer {
  id: number;
  name: string;
  phone?: string;
  notes?: string;
  created_at: string;
  total_outstanding?: number;
  total_principal?: number;
  total_fees?: number;
  last_payment_date?: string;
  active_loans?: number;
}

export interface Loan {
  id: number;
  customer_id: number;
  customer_name?: string;
  customer_phone?: string;
  original_amount: number;
  remaining_principal: number;
  daily_fee_type: 'fixed' | 'percentage';
  daily_fee_value: number;
  fee_basis: 'original' | 'remaining';
  fee_start_date: string;
  loan_start_date: string;
  accrued_fees: number;
  total_paid: number;
  status: 'active' | 'paid';
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface LoanPayment {
  id: number;
  loan_id: number;
  customer_id: number;
  total_payment: number;
  principal_portion: number;
  fee_portion: number;
  payment_method?: PaymentMethod;
  payment_date: string;
  notes?: string;
  created_at: string;
  created_by?: number;
}

export interface FeeAccrual {
  id: number;
  loan_id: number;
  accrual_date: string;
  fee_amount: number;
  basis_amount: number;
  created_at: string;
}

export interface CashboxEntry {
  id: number;
  type: 'in' | 'out';
  category: string;
  amount: number;
  description: string;
  reference_id?: number;
  reference_type?: string;
  entry_date: string;
  created_at: string;
  created_by?: number;
  created_by_name?: string;
}

export interface Expense {
  id: number;
  description: string;
  amount: number;
  category: string;
  expense_date: string;
  created_at: string;
  created_by?: number;
  created_by_name?: string;
}

export interface ReportSummary {
  dateFrom: string;
  dateTo: string;
  transactions: {
    total_transactions: number;
    total_customer_amount: number;
    total_machine_amount: number;
    total_net_profit: number;
  };
  by_machine: Array<{
    machine_id: number;
    machine_name: string;
    transactions: number;
    customer_amount: number;
    machine_amount: number;
    net_profit: number;
  }>;
  by_service: Array<{
    service_type: ServiceType;
    transactions: number;
    customer_amount: number;
    machine_amount: number;
    net_profit: number;
  }>;
  by_payment_method?: Array<{
    payment_method: PaymentMethod;
    transactions: number;
    customer_amount: number;
    machine_amount: number;
    net_profit: number;
  }>;
  channel_reconciliation?: Array<{
    channel: string;
    total_inflow: number;
    total_outflow: number;
    net_balance: number;
  }>;
  expenses: number;
  net_income: number;
  new_loans: number;
  loan_payments: number;
  total_outstanding: number;
  total_fees: number;
  machine_balances: Machine[];
  cashbox_in: number;
  cashbox_out: number;
  cashbox_balance: number;
  recent_transactions?: Transaction[];
  chart_data?: Array<{
    date: string;
    transactions: number;
    revenue: number;
    profit: number;
  }>;
}
