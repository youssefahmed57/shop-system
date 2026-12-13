import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Calendar,
  Download,
  Printer,
  TrendingUp,
  DollarSign,
  Receipt,
  Smartphone,
  PieChart as PieIcon,
  Filter,
  CheckCircle2,
  Wallet
} from 'lucide-react';
import { api } from '../lib/api';
import { ReportSummary, ServiceType } from '../types';
import {
  formatCurrency,
  formatDate,
  SERVICE_MAP,
  PAYMENT_METHODS_MAP,
  printHtmlSection,
  exportTableToExcel
} from '../lib/utils';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';
import dayjs from 'dayjs';
import toast from 'react-hot-toast';

export const ReportsPage: React.FC = () => {
  const [periodType, setPeriodType] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('daily');
  const [dailyDate, setDailyDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [monthlyDate, setMonthlyDate] = useState(dayjs().format('YYYY-MM'));
  const [customFrom, setCustomFrom] = useState(dayjs().startOf('month').format('YYYY-MM-DD'));
  const [customTo, setCustomTo] = useState(dayjs().format('YYYY-MM-DD'));

  // Fetch report data
  const { data, isLoading } = useQuery<ReportSummary>({
    queryKey: ['reports', periodType, dailyDate, monthlyDate, customFrom, customTo],
    queryFn: async () => {
      let endpoint = `/reports/daily?date=${dailyDate}`;
      if (periodType === 'weekly') {
        endpoint = `/reports/weekly?date=${dailyDate}`;
      } else if (periodType === 'monthly') {
        endpoint = `/reports/monthly?month=${monthlyDate}`;
      } else if (periodType === 'custom') {
        endpoint = `/reports/custom?date_from=${customFrom}&date_to=${customTo}`;
      }
      return (await api.get(endpoint)).data;
    },
  });

  const handleDownloadExcel = async () => {
    try {
      const from = data?.dateFrom || dailyDate;
      const to = data?.dateTo || dailyDate;
      window.open(`/api/reports/export-excel?date_from=${from}&date_to=${to}`, '_blank');
      toast.success('جاري تنزيل ملف التقرير Excel...');
    } catch (e) {
      toast.error('فشل تنزيل ملف التقرير');
    }
  };

  if (isLoading) {
    return <LoadingSpinner message="جاري استخراج التقارير والبيانات المالية..." size="lg" />;
  }

  const tx = data?.transactions || {
    total_transactions: 0,
    total_customer_amount: 0,
    total_machine_amount: 0,
    total_net_profit: 0,
  };
  const expenses = data?.expenses || 0;
  const netIncome = data?.net_income || 0;
  const byMachine = data?.by_machine || [];
  const byService = data?.by_service || [];

  const barChartColors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-800">التقارير والأرباح المالية</h2>
          <p className="text-xs text-slate-500 mt-1">
            كشوف الحسابات الدورية، أرباح الماكينات، إحصائيات الخدمات، وصافي الدخل الفعلي
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={handleDownloadExcel} className="btn-secondary !py-2 !px-3 text-xs">
            <Download className="w-4 h-4 text-emerald-600" />
            <span>تنزيل Excel</span>
          </button>

          <button
            onClick={() => printHtmlSection('report-printable-area')}
            className="btn-secondary !py-2 !px-3 text-xs"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>طباعة التقرير</span>
          </button>
        </div>
      </div>

      {/* Period Selector Tabs & Date pickers */}
      <div className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setPeriodType('daily')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                periodType === 'daily'
                  ? 'bg-white text-blue-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              تقرير يومي
            </button>

            <button
              onClick={() => setPeriodType('weekly')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                periodType === 'weekly'
                  ? 'bg-white text-blue-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              أسبوعي
            </button>

            <button
              onClick={() => setPeriodType('monthly')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                periodType === 'monthly'
                  ? 'bg-white text-blue-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              شهري
            </button>

            <button
              onClick={() => setPeriodType('custom')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                periodType === 'custom'
                  ? 'bg-white text-blue-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              فترة مخصصة
            </button>
          </div>

          {/* Dynamic Date Inputs based on mode */}
          <div className="flex items-center gap-2">
            {periodType === 'daily' && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-semibold">اليوم:</span>
                <input
                  type="date"
                  value={dailyDate}
                  onChange={(e) => setDailyDate(e.target.value)}
                  className="input-field text-xs font-mono"
                />
              </div>
            )}

            {periodType === 'weekly' && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-semibold">أسبوع يحتوي تاريخ:</span>
                <input
                  type="date"
                  value={dailyDate}
                  onChange={(e) => setDailyDate(e.target.value)}
                  className="input-field text-xs font-mono"
                />
              </div>
            )}

            {periodType === 'monthly' && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-semibold">الشهر:</span>
                <input
                  type="month"
                  value={monthlyDate}
                  onChange={(e) => setMonthlyDate(e.target.value)}
                  className="input-field text-xs font-mono"
                />
              </div>
            )}

            {periodType === 'custom' && (
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="input-field text-xs font-mono"
                />
                <span className="text-slate-400">إلى</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="input-field text-xs font-mono"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Printable Area Wrapper */}
      <div id="report-printable-area" className="space-y-6">
        {/* Report Header for Print */}
        <div className="hidden print:block text-center border-b pb-4 mb-4">
          <h2 className="text-xl font-bold">تقرير النشاط المالي للمتجر</h2>
          <p className="text-xs text-slate-500">
            الفترة من: {data?.dateFrom} إلى: {data?.dateTo}
          </p>
        </div>

        {/* Financial KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card bg-blue-50/50 border-blue-200">
            <span className="text-xs font-bold text-slate-500 block">إجمالي المقبوض من العملاء</span>
            <span className="text-2xl font-black text-blue-700 block mt-1">
              {formatCurrency(tx.total_customer_amount)}
            </span>
            <span className="text-[11px] text-slate-400 mt-1 block">
              عدد العمليات: {tx.total_transactions} عملية
            </span>
          </div>

          <div className="card bg-slate-50 border-slate-200">
            <span className="text-xs font-bold text-slate-500 block">المسحوب من أرصدة الماكينات</span>
            <span className="text-2xl font-black text-slate-800 block mt-1">
              {formatCurrency(tx.total_machine_amount)}
            </span>
            <span className="text-[11px] text-slate-400 mt-1 block">تكلفة الرصيد الفعلي</span>
          </div>

          <div className="card bg-emerald-50/50 border-emerald-200">
            <span className="text-xs font-bold text-slate-500 block">أرباح المعاملات الصافية</span>
            <span className="text-2xl font-black text-emerald-700 block mt-1">
              +{formatCurrency(tx.total_net_profit)}
            </span>
            <span className="text-[11px] text-slate-400 mt-1 block">فارق الاستلام من الخصم</span>
          </div>

          <div className={`card border ${netIncome >= 0 ? 'bg-gradient-to-tr from-emerald-600 to-teal-700 text-white' : 'bg-rose-600 text-white'}`}>
            <span className="text-xs font-bold opacity-80 block">صافي الدخل النهائي (Net Income)</span>
            <span className="text-2xl font-black block mt-1">
              {formatCurrency(netIncome)}
            </span>
            <span className="text-[11px] opacity-80 mt-1 block">
              بعد خصم المصروفات ({formatCurrency(expenses)})
            </span>
          </div>
        </div>

        {/* Breakdown by Machines & Services Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Machines Performance Table */}
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-blue-600" />
                <span>أداء الماكينات خلال الفترة</span>
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 bg-slate-50 font-bold">
                    <th className="py-2.5 px-3">الماكينة</th>
                    <th className="py-2.5 px-3">العمليات</th>
                    <th className="py-2.5 px-3">المبيعات</th>
                    <th className="py-2.5 px-3">المسحوب</th>
                    <th className="py-2.5 px-3">الربح</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {byMachine.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        لا توجد عمليات مسجلة للماكينات في هذه الفترة
                      </td>
                    </tr>
                  ) : (
                    byMachine.map((m) => (
                      <tr key={m.machine_id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-bold text-slate-800">{m.machine_name}</td>
                        <td className="py-2.5 px-3 font-semibold">{m.transactions}</td>
                        <td className="py-2.5 px-3">{formatCurrency(m.customer_amount)}</td>
                        <td className="py-2.5 px-3 text-slate-600">{formatCurrency(m.machine_amount)}</td>
                        <td className="py-2.5 px-3 text-emerald-600 font-bold">
                          +{formatCurrency(m.net_profit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Services Performance Table */}
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-indigo-600" />
                <span>أداء الخدمات والعمليات الأكثر ربحاً</span>
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 bg-slate-50 font-bold">
                    <th className="py-2.5 px-3">الخدمة</th>
                    <th className="py-2.5 px-3">العدد</th>
                    <th className="py-2.5 px-3">إجمالي المقبوض</th>
                    <th className="py-2.5 px-3">أرباح الخدمة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {byService.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        لا توجد بيانات لخدمات منفذة في هذه الفترة
                      </td>
                    </tr>
                  ) : (
                    byService.map((s) => {
                      const sInfo = SERVICE_MAP[s.service_type] || {
                        label: s.service_type,
                        color: 'text-slate-700',
                        bg: 'bg-slate-50',
                      };
                      return (
                        <tr key={s.service_type} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3">
                            <span className={`badge ${sInfo.bg} ${sInfo.color}`}>
                              {sInfo.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-semibold">{s.transactions}</td>
                          <td className="py-2.5 px-3 font-bold">{formatCurrency(s.customer_amount)}</td>
                          <td className="py-2.5 px-3 text-emerald-600 font-bold">
                            +{formatCurrency(s.net_profit)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Payment Channels Reconciliation Section */}
        {data?.channel_reconciliation && data.channel_reconciliation.length > 0 && (
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <Wallet className="w-5 h-5 text-emerald-600" />
                <span>تسوية قنوات الدفع (الخزينة النقدية والتحصيلات الإلكترونية)</span>
              </h3>
              <span className="text-xs text-slate-400">
                فصل حركات النقدية بالدرج عن محافظ التحصيل الإلكتروني
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 bg-slate-50 font-bold">
                    <th className="py-2.5 px-3">القناة / الحساب</th>
                    <th className="py-2.5 px-3">إجمالي المقبوض (وارد)</th>
                    <th className="py-2.5 px-3">إجمالي المدفوع (صادر)</th>
                    <th className="py-2.5 px-3">صافي الرصيد للفترة</th>
                    <th className="py-2.5 px-3">النوع والتسوية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {data.channel_reconciliation.map((c) => {
                    const pInfo = PAYMENT_METHODS_MAP[c.channel] || {
                      label: c.channel === 'cash' ? 'الخزينة النقدية (كاش)' : c.channel,
                      color: 'text-slate-700',
                      bg: 'bg-slate-50'
                    };
                    return (
                      <tr key={c.channel} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-bold">
                          <span className={`badge ${pInfo.bg} ${pInfo.color}`}>
                            {pInfo.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-emerald-600">
                          +{formatCurrency(c.total_inflow)}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-rose-600">
                          -{formatCurrency(c.total_outflow)}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-black text-slate-900">
                          {formatCurrency(c.net_balance)}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-500">
                          {c.channel === 'cash' ? (
                            <span className="text-emerald-700 font-semibold">
                              ✓ رصيد فعلي داخل درج المحل
                            </span>
                          ) : (
                            <span className="text-blue-700 font-semibold">
                              ⚡ محفظة / حساب تسوية إلكتروني
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Visual Chart Comparison */}
        {byService.length > 0 && (
          <div className="card no-print">
            <h3 className="text-base font-bold text-slate-800 mb-4">
              مقارنة أرباح الخدمات المنفذة (ج.م)
            </h3>
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={byService.map((s) => ({
                    name: SERVICE_MAP[s.service_type]?.label || s.service_type,
                    profit: s.net_profit,
                  }))}
                  margin={{ top: 10, right: 10, left: 10, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} interval={0} angle={-15} textAnchor="end" />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip formatter={(val: any) => formatCurrency(val)} />
                  <Bar dataKey="profit" radius={[6, 6, 0, 0]} name="الربح">
                    {byService.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={barChartColors[index % barChartColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
