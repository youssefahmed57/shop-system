import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  TrendingUp,
  Smartphone,
  Wallet,
  Users,
  Receipt,
  PlusCircle,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Landmark,
  Calculator,
  Calendar,
  DollarSign,
  AlertCircle,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, formatDate, SERVICE_MAP } from '../lib/utils';
import { WalletOpType } from '../types';
import { StatCard } from '../components/common/StatCard';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { QuickTransactionModal } from '../components/transactions/QuickTransactionModal';
import { WalletOperationModal } from '../components/transactions/WalletOperationModal';
import { AdminReplenishModal } from '../components/common/AdminReplenishModal';
import { AdminLoanPayModal } from '../components/common/AdminLoanPayModal';
import { Modal } from '../components/common/Modal';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import toast from 'react-hot-toast';

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [quickTxOpen, setQuickTxOpen] = useState(false);
  const [walletOpOpen, setWalletOpOpen] = useState(false);
  const [walletOpDefaultType, setWalletOpDefaultType] = useState<WalletOpType>('cash_out');
  const [adminReplenishOpen, setAdminReplenishOpen] = useState(false);
  const [adminLoanPayOpen, setAdminLoanPayOpen] = useState(false);
  const [selectedMachineId, setSelectedMachineId] = useState<number | null>(null);

  // Quick Expense Modal state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('general');

  const createExpenseMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/expenses', {
          description: expenseDescription.trim(),
          amount: parseFloat(expenseAmount),
          category: expenseCategory,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      toast.success('تم تسجيل المصروف وخصمه من الدرج بنجاح');
      setExpenseModalOpen(false);
      setExpenseDescription('');
      setExpenseAmount('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل تسجيل المصروف'),
  });

  // Fetch dashboard data
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await api.get('/reports/dashboard')).data,
    refetchInterval: 30000,
  });

  if (isLoading) {
    return <LoadingSpinner message="جاري تحميل لوحة التحكم..." size="lg" />;
  }

  const txToday = data?.transactions || {};
  const machineBalances = data?.machine_balances || [];
  const totalMachineBalance = machineBalances.reduce(
    (acc: number, m: any) => acc + (m.current_balance || 0),
    0
  );
  const chartData = data?.chart_data || [];
  const recentTransactions = data?.recent_transactions || [];

  return (
    <div className="space-y-6">
      {/* Top Banner with Today's Date & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-800">لوحة التحكم الرئيسية</h2>
          <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            <span>اليوم: {formatDate(new Date().toISOString())}</span>
            <span className="text-slate-300">|</span>
            <span className="text-emerald-600 font-semibold">متابعة فورية للماكينات والمبيعات</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => refetch()}
            className="btn-secondary !py-2 !px-3 text-xs"
            title="تحديث البيانات"
          >
            <RefreshCw className="w-4 h-4" />
            <span className="hidden sm:inline">تحديث</span>
          </button>

          <button
            onClick={() => setWalletOpOpen(true)}
            className="btn-secondary !py-2 !px-3 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200"
          >
            <Smartphone className="w-4 h-4 text-rose-600" />
            <span>عمليات المحافظ والكاش</span>
          </button>

          <button
            onClick={() => setQuickTxOpen(true)}
            className="btn-primary !py-2 !px-4 text-xs sm:text-sm font-bold shadow-md shadow-blue-600/20"
          >
            <PlusCircle className="w-4 h-4" />
            <span>معاملة ماكينة جديدة</span>
          </button>
        </div>
      </div>

      {/* 🚀 One-Touch Fast Cashier Hub (مركز العمليات اليومية السريعة) */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>
            <h3 className="font-black text-sm text-slate-800">مركز العمليات السريعة (بلمسة واحدة)</h3>
          </div>
          <span className="text-[11px] text-slate-400 font-medium">كل عمليات المحل في متناول يدك فوراً</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {/* 1. Fast Machine Recharge */}
          <button
            onClick={() => setQuickTxOpen(true)}
            className="p-3.5 rounded-xl border border-blue-200 bg-gradient-to-b from-blue-50/70 to-blue-50/20 hover:from-blue-100 hover:to-blue-50 text-right transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-xs text-blue-950">شحن ماكينة</span>
              <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs group-hover:scale-110 transition-transform">
                <Zap className="w-4 h-4 fill-white" />
              </div>
            </div>
            <span className="text-[10px] text-blue-700/80 font-bold">فوري، أمان، كروت</span>
          </button>

          {/* 2. Fast Cash Out */}
          <button
            onClick={() => {
              setWalletOpDefaultType('cash_out');
              setWalletOpOpen(true);
            }}
            className="p-3.5 rounded-xl border border-emerald-200 bg-gradient-to-b from-emerald-50/70 to-emerald-50/20 hover:from-emerald-100 hover:to-emerald-50 text-right transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-xs text-emerald-950">سحب كاش للزبون</span>
              <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs group-hover:scale-110 transition-transform">
                <ArrowDownLeft className="w-4 h-4" />
              </div>
            </div>
            <span className="text-[10px] text-emerald-700/80 font-bold">حول للمحفظة واستلم كاش</span>
          </button>

          {/* 3. Fast Cash In */}
          <button
            onClick={() => {
              setWalletOpDefaultType('cash_in');
              setWalletOpOpen(true);
            }}
            className="p-3.5 rounded-xl border border-purple-200 bg-gradient-to-b from-purple-50/70 to-purple-50/20 hover:from-purple-100 hover:to-purple-50 text-right transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-xs text-purple-950">تحويل كاش لمحفظة</span>
              <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center shadow-xs group-hover:scale-110 transition-transform">
                <ArrowUpRight className="w-4 h-4" />
              </div>
            </div>
            <span className="text-[10px] text-purple-700/80 font-bold">دفع كاش ونحول له</span>
          </button>

          {/* 4. Fast Wallet Exchange */}
          <button
            onClick={() => {
              setWalletOpDefaultType('wallet_to_wallet');
              setWalletOpOpen(true);
            }}
            className="p-3.5 rounded-xl border border-indigo-200 bg-gradient-to-b from-indigo-50/70 to-indigo-50/20 hover:from-indigo-100 hover:to-indigo-50 text-right transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-xs text-indigo-950">تبديل محافظ</span>
              <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs group-hover:scale-110 transition-transform">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
            </div>
            <span className="text-[10px] text-indigo-700/80 font-bold">فودافون لـ إنستاباي</span>
          </button>

          {/* 5. Fast Expense */}
          <button
            onClick={() => setExpenseModalOpen(true)}
            className="p-3.5 rounded-xl border border-rose-200 bg-gradient-to-b from-rose-50/70 to-rose-50/20 hover:from-rose-100 hover:to-rose-50 text-right transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-xs text-rose-950">خوارج ومصروفات</span>
              <div className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-xs group-hover:scale-110 transition-transform">
                <Receipt className="w-4 h-4" />
              </div>
            </div>
            <span className="text-[10px] text-rose-700/80 font-bold">كهرباء، أكل، بضاعة...</span>
          </button>

          {/* 6. Machine Replenish */}
          <button
            onClick={() => {
              setSelectedMachineId(null);
              setAdminReplenishOpen(true);
            }}
            className="p-3.5 rounded-xl border border-amber-200 bg-gradient-to-b from-amber-50/70 to-amber-50/20 hover:from-amber-100 hover:to-amber-50 text-right transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-xs text-amber-950">تغذية ماكينة</span>
              <div className="w-7 h-7 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shadow-xs group-hover:scale-110 transition-transform">
                <Landmark className="w-4 h-4" />
              </div>
            </div>
            <span className="text-[10px] text-amber-800/80 font-bold">شحن رصيد الماكينة</span>
          </button>

          {/* 7. Machine Cash Out (حد حول على الماكينة ويأخد كاش) */}
          <button
            onClick={() => {
              setWalletOpDefaultType('machine_cash_out');
              setWalletOpOpen(true);
            }}
            className="p-3.5 rounded-xl border border-fuchsia-200 bg-gradient-to-b from-fuchsia-50/70 to-fuchsia-50/20 hover:from-fuchsia-100 hover:to-fuchsia-50 text-right transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-xs text-fuchsia-950">تحويل على الماكينة</span>
              <div className="w-7 h-7 rounded-lg bg-fuchsia-600 text-white flex items-center justify-center shadow-xs group-hover:scale-110 transition-transform">
                <Smartphone className="w-4 h-4" />
              </div>
            </div>
            <span className="text-[10px] text-fuchsia-700/80 font-bold">حول واستلم كاش</span>
          </button>
        </div>
      </div>

      {/* 💰 Instant Shop Liquidity Strip (شريط سيولة ورأس مال المحل الفوري) */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-950 rounded-2xl p-4 text-white shadow-md border border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-3">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            <h4 className="font-black text-xs text-slate-200 tracking-wide">ملخص سيولة ورأس مال المحل المتاح الآن</h4>
          </div>
          <div className="text-xs text-slate-400">
            إجمالي السيولة الحالية:{' '}
            <strong className="text-emerald-400 font-mono text-sm font-black">
              {formatCurrency(data?.total_liquidity || 0)}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-800/70 p-2.5 rounded-xl border border-slate-700/60">
            <span className="text-slate-400 text-[11px] block">💵 كاش في الدرج:</span>
            <strong className="text-sm font-black text-white font-mono mt-0.5 block">
              {formatCurrency(data?.drawer_balance || 0)}
            </strong>
          </div>

          <div className="bg-slate-800/70 p-2.5 rounded-xl border border-slate-700/60">
            <span className="text-slate-400 text-[11px] block">⚡ رصيد في المكن:</span>
            <strong className="text-sm font-black text-blue-300 font-mono mt-0.5 block">
              {formatCurrency(data?.machines_balance || 0)}
            </strong>
          </div>

          <div className="bg-slate-800/70 p-2.5 rounded-xl border border-slate-700/60">
            <span className="text-slate-400 text-[11px] block">📱 محافظ كاش وإنستا:</span>
            <strong className="text-sm font-black text-rose-300 font-mono mt-0.5 block">
              {formatCurrency(data?.wallets_balance || 0)}
            </strong>
          </div>

          <div className="bg-slate-800/70 p-2.5 rounded-xl border border-slate-700/60">
            <span className="text-slate-400 text-[11px] block">⏳ شكك وشحن آجل بالخارج:</span>
            <strong className="text-sm font-black text-amber-300 font-mono mt-0.5 block">
              {formatCurrency(data?.uncollected_tx_total || 0)}
            </strong>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="أرباح اليوم الصافية"
          value={formatCurrency(txToday.total_net_profit || 0)}
          subtitle={`عدد المعاملات: ${txToday.total_transactions || 0}`}
          icon={TrendingUp}
          iconBg="bg-emerald-50"
          iconColor="text-emerald-600"
          onClick={() => navigate('/transactions')}
        />

        <StatCard
          title="مبيعات اليوم الكلية"
          value={formatCurrency(txToday.total_customer_amount || 0)}
          subtitle={`المسحوب: ${formatCurrency(txToday.total_machine_amount || 0)}`}
          icon={DollarSign}
          iconBg="bg-blue-50"
          iconColor="text-blue-600"
          onClick={() => navigate('/transactions')}
        />

        <StatCard
          title="إجمالي أرصدة الماكينات"
          value={formatCurrency(totalMachineBalance)}
          subtitle={`${machineBalances.length} ماكينات دفع متصلة`}
          icon={Smartphone}
          iconBg="bg-indigo-50"
          iconColor="text-indigo-600"
          onClick={() => navigate('/machines')}
        />

        <StatCard
          title="سلف العملاء المستحقة"
          value={formatCurrency(data?.total_outstanding || 0)}
          subtitle={`منها فوائد: ${formatCurrency(data?.total_fees || 0)}`}
          icon={Users}
          iconBg="bg-amber-50"
          iconColor="text-amber-600"
          onClick={() => navigate('/customers')}
        />
      </div>

      {/* Machines Quick Balances Grid */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-blue-600" />
            <span>حالة وأرصدة الماكينات الحالية</span>
          </h3>
          <button
            onClick={() => navigate('/machines')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
          >
            <span>عرض كل الماكينات</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {machineBalances.map((machine: any) => (
            <div
              key={machine.id}
              className="card card-hover flex flex-col justify-between border-slate-200"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-extrabold text-base text-slate-800">{machine.name}</span>
                  <span
                    className={`badge ${
                      machine.current_balance > 1000
                        ? 'badge-success'
                        : machine.current_balance > 300
                        ? 'badge-warning'
                        : 'badge-danger'
                    }`}
                  >
                    {machine.current_balance > 300 ? 'رصيد متاح' : 'رصيد منخفض'}
                  </span>
                </div>

                <div className="text-2xl font-black text-slate-900 mt-2">
                  {formatCurrency(machine.current_balance)}
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
                  <div>
                    <span>إجمالي المسحوب:</span>
                    <strong className="block text-slate-700 font-semibold">
                      {formatCurrency(machine.total_withdrawn)}
                    </strong>
                  </div>
                  <div>
                    <span>إجمالي الأرباح:</span>
                    <strong className="block text-emerald-600 font-semibold">
                      {formatCurrency(machine.total_profit)}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 flex items-center gap-2">
                <button
                  onClick={() => {
                    setSelectedMachineId(machine.id);
                    setAdminReplenishOpen(true);
                  }}
                  className="btn-secondary !bg-amber-50 hover:!bg-amber-100 text-amber-900 border border-amber-200 !py-1.5 w-full text-xs font-bold flex items-center justify-center gap-1"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                  <span>شحن الماكينة</span>
                </button>
                <button
                  onClick={() => {
                    setSelectedMachineId(machine.id);
                    setQuickTxOpen(true);
                  }}
                  className="btn-primary !py-1.5 w-full text-xs"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>معاملة</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Revenue & Profit Chart Section */}
      <div className="card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
          <div>
            <h3 className="text-base font-bold text-slate-800">
              حركة الأرباح والمبيعات خلال آخر 7 أيام
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">مقارنة بين الإيرادات المحصلة وصافي الربح اليومي</p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-blue-600">
              <span className="w-3 h-3 rounded-full bg-blue-500"></span>
              <span>المبيعات (Revenue)</span>
            </span>
            <span className="flex items-center gap-1.5 text-emerald-600">
              <span className="w-3 h-3 rounded-full bg-emerald-500"></span>
              <span>صافي الربح (Profit)</span>
            </span>
          </div>
        </div>

        <div className="h-64 w-full" dir="ltr">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} />
                <Tooltip
                  formatter={(val: any) => formatCurrency(val)}
                  labelFormatter={(lbl) => `التاريخ: ${lbl}`}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorRevenue)"
                  name="المبيعات"
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  stroke="#10b981"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorProfit)"
                  name="الربح"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-slate-400 text-xs">
              لا توجد بيانات كافية لعرض الرسم البياني بعد
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions Table */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-800">أحدث المعاملات اليوم</h3>
            <p className="text-xs text-slate-500 mt-0.5">آخر 10 عمليات تمت بنجاح على الماكينات</p>
          </div>
          <button
            onClick={() => navigate('/transactions')}
            className="btn-secondary !py-1.5 !px-3 text-xs"
          >
            عرض سجل المعاملات كامل
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500 bg-slate-50/60">
                <th className="py-2.5 px-3 font-semibold">رقم</th>
                <th className="py-2.5 px-3 font-semibold">نوع الخدمة</th>
                <th className="py-2.5 px-3 font-semibold">الماكينة</th>
                <th className="py-2.5 px-3 font-semibold">من العميل</th>
                <th className="py-2.5 px-3 font-semibold">من الماكينة</th>
                <th className="py-2.5 px-3 font-semibold">صافي الربح</th>
                <th className="py-2.5 px-3 font-semibold">التوقيت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {recentTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    لم يتم تسجيل أي معاملات بعد اليوم
                  </td>
                </tr>
              ) : (
                recentTransactions.map((tx: any) => {
                  const sInfo = SERVICE_MAP[tx.service_type as keyof typeof SERVICE_MAP] || {
                    label: tx.service_type,
                    color: 'text-slate-700',
                    bg: 'bg-slate-50 border-slate-200',
                  };
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-500">#{tx.id}</td>
                      <td className="py-2.5 px-3">
                        <span className={`badge ${sInfo.bg} ${sInfo.color}`}>
                          {sInfo.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 font-semibold">{tx.machine_name}</td>
                      <td className="py-2.5 px-3 text-slate-900 font-bold">
                        {formatCurrency(tx.customer_amount)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {formatCurrency(tx.machine_amount)}
                      </td>
                      <td className="py-2.5 px-3 text-emerald-600 font-bold">
                        +{formatCurrency(tx.net_profit)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 font-mono">
                        {formatDate(tx.transaction_date, true)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Global Quick Transaction Modal */}
      <QuickTransactionModal
        isOpen={quickTxOpen}
        onClose={() => setQuickTxOpen(false)}
        defaultMachineId={selectedMachineId || undefined}
      />

      {/* Admin Machine Replenish Modal */}
      <AdminReplenishModal
        isOpen={adminReplenishOpen}
        onClose={() => setAdminReplenishOpen(false)}
        defaultMachineId={selectedMachineId || undefined}
      />

      {/* Admin Loan Repayment Modal */}
      <AdminLoanPayModal
        isOpen={adminLoanPayOpen}
        onClose={() => setAdminLoanPayOpen(false)}
      />

      {/* Wallet Operations Modal */}
      <WalletOperationModal
        isOpen={walletOpOpen}
        onClose={() => setWalletOpOpen(false)}
        defaultOpType={walletOpDefaultType}
      />

      {/* Quick Expense Modal */}
      <Modal
        isOpen={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="تسجيل خارج / مصروف جديد"
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createExpenseMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">بيان ووصف المصروف *</label>
            <input
              type="text"
              required
              value={expenseDescription}
              onChange={(e) => setExpenseDescription(e.target.value)}
              placeholder="مثال: فاتورة كهرباء، وجبة غداء، نثريات..."
              className="input-field text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (ج.م) *</label>
            <input
              type="number"
              step="any"
              min="0.1"
              required
              value={expenseAmount}
              onChange={(e) => setExpenseAmount(e.target.value)}
              placeholder="0.00"
              className="input-field text-base font-bold font-mono text-rose-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-slate-400 font-bold ml-1">مبالغ سريعة:</span>
            {[10, 20, 50, 100, 200, 500].map((amt) => (
              <button
                type="button"
                key={amt}
                onClick={() => setExpenseAmount(String(amt))}
                className="px-2 py-0.5 bg-slate-100 hover:bg-rose-600 hover:text-white rounded text-[11px] font-mono font-bold"
              >
                {amt}
              </button>
            ))}
          </div>

          <span className="text-[11px] text-slate-400 block pt-1">
            ✓ سيتم خصم هذا المبلغ فوراً من درج النقدية الفعلي كاش.
          </span>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={createExpenseMutation.isPending}
              className="btn-primary !bg-rose-600 hover:!bg-rose-700"
            >
              {createExpenseMutation.isPending ? 'جاري الحفظ...' : 'تأكيد وصرف المصروف'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
