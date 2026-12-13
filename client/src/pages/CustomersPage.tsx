import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  Plus,
  Search,
  DollarSign,
  Phone,
  FileText,
  Calendar,
  CreditCard,
  CheckCircle2,
  Clock,
  Calculator,
  ArrowDownLeft,
  ChevronRight,
  UserCheck,
  Edit2,
  Trash2,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';
import { api } from '../lib/api';
import { Customer, Loan, LoanPayment } from '../types';
import { formatCurrency, formatDate } from '../lib/utils';
import { Modal } from '../components/common/Modal';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { AdminLoanPayModal } from '../components/common/AdminLoanPayModal';
import toast from 'react-hot-toast';
import dayjs from 'dayjs';

export const CustomersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'customers' | 'loans'>('customers');
  const [search, setSearch] = useState('');
  const [loanStatusFilter, setLoanStatusFilter] = useState<'all' | 'active' | 'paid'>('active');

  // Modals state
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [customerDetailsModalOpen, setCustomerDetailsModalOpen] = useState(false);

  // Selected entities
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedLoan, setSelectedLoan] = useState<Loan | null>(null);

  // Form states - Customer
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custNotes, setCustNotes] = useState('');

  // Form states - Loan
  const [loanCustId, setLoanCustId] = useState<number | ''>('');
  const [loanAmount, setLoanAmount] = useState('');
  const [dailyFeeType, setDailyFeeType] = useState<'fixed' | 'percentage'>('fixed');
  const [dailyFeeValue, setDailyFeeValue] = useState('0');
  const [feeBasis, setFeeBasis] = useState<'original' | 'remaining'>('original');
  const [feeStartDate, setFeeStartDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [loanStartDate, setLoanStartDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [loanNotes, setLoanNotes] = useState('');
  const [loanAdminPassword, setLoanAdminPassword] = useState('');

  // Form states - Payment
  const [payTotal, setPayTotal] = useState('');
  const [payPrincipal, setPayPrincipal] = useState('');
  const [payFee, setPayFee] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Fetch customers
  const { data: customers = [], isLoading: isCustLoading } = useQuery<Customer[]>({
    queryKey: ['customers', search],
    queryFn: async () => {
      const q = search ? `?search=${encodeURIComponent(search)}` : '';
      return (await api.get(`/customers${q}`)).data;
    },
  });

  // Fetch loans
  const { data: loans = [], isLoading: isLoansLoading } = useQuery<Loan[]>({
    queryKey: ['loans', loanStatusFilter, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (loanStatusFilter !== 'all') params.append('status', loanStatusFilter);
      if (search) params.append('search', search);
      return (await api.get(`/loans?${params.toString()}`)).data;
    },
  });

  // Fetch customer details
  const { data: customerDetails } = useQuery({
    queryKey: ['customer-details', selectedCustomer?.id],
    queryFn: async () => (await api.get(`/customers/${selectedCustomer!.id}`)).data,
    enabled: !!selectedCustomer && customerDetailsModalOpen,
  });

  // Accrue daily fees mutation
  const accrueMutation = useMutation({
    mutationFn: async () => (await api.post('/loans/accrue-fees')).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(data?.message || 'تم احتساب الرسوم اليومية بنجاح');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل احتساب الرسوم اليومية'),
  });

  // Create customer mutation
  const createCustomerMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/customers', {
          name: custName.trim(),
          phone: custPhone.trim() || undefined,
          notes: custNotes.trim() || undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      toast.success('تمت إضافة العميل بنجاح');
      setCustomerModalOpen(false);
      setCustName('');
      setCustPhone('');
      setCustNotes('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل إضافة العميل'),
  });

  // Create loan mutation
  const createLoanMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/loans', {
          customer_id: Number(loanCustId),
          original_amount: parseFloat(loanAmount),
          daily_fee_type: dailyFeeType,
          daily_fee_value: parseFloat(dailyFeeValue) || 0,
          fee_basis: feeBasis,
          fee_start_date: feeStartDate,
          loan_start_date: loanStartDate,
          notes: loanNotes.trim() || undefined,
          admin_password: loanAdminPassword,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      toast.success('تم صرف السلفة وتسجيل خروج النقدية من الخزينة بنجاح');
      setLoanModalOpen(false);
      setLoanAmount('');
      setLoanNotes('');
      setLoanAdminPassword('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل صرف السلفة'),
  });

  // Record payment mutation
  const payMutation = useMutation({
    mutationFn: async () => {
      if (!selectedLoan) return;
      return (
        await api.post(`/loans/${selectedLoan.id}/pay`, {
          total_payment: parseFloat(payTotal),
          principal_portion: payPrincipal ? parseFloat(payPrincipal) : undefined,
          fee_portion: payFee ? parseFloat(payFee) : undefined,
          notes: payNotes.trim() || undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      toast.success('تم تسجيل سداد السلفة وإيداع المبلغ في الخزينة بنجاح');
      setPaymentModalOpen(false);
      setSelectedLoan(null);
      setPayTotal('');
      setPayPrincipal('');
      setPayFee('');
      setPayNotes('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل تسجيل السداد'),
  });

  const totalOutstandingAll = customers.reduce((s, c) => s + (c.total_outstanding || 0), 0);
  const totalFeesAll = customers.reduce((s, c) => s + (c.total_fees || 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-800">إدارة العملاء والسلف</h2>
          <p className="text-xs text-slate-500 mt-1">
            متابعة ديون العملاء، صرف السلف بالفوائد اليومية (مبلغ ثابت أو نسبة)، وتسجيل السدادات
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => accrueMutation.mutate()}
            disabled={accrueMutation.isPending}
            className="btn-secondary !py-2 !px-3 text-xs border border-slate-300"
            title="حساب الرسوم اليومية لجميع السلف النشطة التي حان موعدها اليوم"
          >
            <Calculator className={`w-4 h-4 text-blue-600 ${accrueMutation.isPending ? 'animate-spin' : ''}`} />
            <span>{accrueMutation.isPending ? 'جاري الحساب...' : 'حساب الفوائد اليومية'}</span>
          </button>

          <button
            onClick={() => setCustomerModalOpen(true)}
            className="btn-secondary !py-2 !px-3 text-xs"
          >
            <Users className="w-4 h-4 text-slate-600" />
            <span>عميل جديد</span>
          </button>

          <button
            onClick={() => {
              if (customers.length > 0 && loanCustId === '') {
                setLoanCustId(customers[0].id);
              }
              setLoanModalOpen(true);
            }}
            className="btn-primary !py-2 !px-4 text-xs sm:text-sm font-bold shadow-md shadow-blue-600/20"
          >
            <Plus className="w-4 h-4" />
            <span>صرف سلفة جديدة</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card bg-amber-50/50 border-amber-200">
          <span className="text-xs font-semibold text-slate-500 block">إجمالي المديونيات المستحقة</span>
          <span className="text-2xl font-black text-amber-700 block mt-1">
            {formatCurrency(totalOutstandingAll)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">أصل المبلغ + الفوائد المتراكمة</span>
        </div>

        <div className="card bg-blue-50/50 border-blue-200">
          <span className="text-xs font-semibold text-slate-500 block">إجمالي الفوائد المتراكمة</span>
          <span className="text-2xl font-black text-blue-700 block mt-1">
            {formatCurrency(totalFeesAll)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">أرباح فوائد السلف المحسوبة</span>
        </div>

        <div className="card bg-slate-50 border-slate-200">
          <span className="text-xs font-semibold text-slate-500 block">إجمالي العملاء المسجلين</span>
          <span className="text-2xl font-black text-slate-800 block mt-1">{customers.length} عميل</span>
          <span className="text-[11px] text-slate-400 mt-1 block">منهم من لديه سلف نشطة</span>
        </div>
      </div>

      {/* Navigation Tabs & Search */}
      <div className="card !p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
          <button
            onClick={() => setActiveTab('customers')}
            className={`flex-1 sm:flex-initial px-5 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'customers'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            دليل العملاء ({customers.length})
          </button>

          <button
            onClick={() => setActiveTab('loans')}
            className={`flex-1 sm:flex-initial px-5 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'loans'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            سجل السلف ({loans.length})
          </button>
        </div>

        <div className="w-full sm:w-72 relative">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو رقم الهاتف..."
            className="input-field text-xs pr-8"
          />
          <Search className="w-4 h-4 text-slate-400 absolute right-2.5 top-2.5" />
        </div>
      </div>

      {/* TAB 1: Customers Directory */}
      {activeTab === 'customers' && (
        <div className="card">
          {isCustLoading ? (
            <LoadingSpinner message="جاري تحميل العملاء..." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/80 font-bold">
                    <th className="py-3 px-3">العميل</th>
                    <th className="py-3 px-3">رقم الهاتف</th>
                    <th className="py-3 px-3">أصل الدين المتبقي</th>
                    <th className="py-3 px-3">الفوائد المتراكمة</th>
                    <th className="py-3 px-3">إجمالي المستحق</th>
                    <th className="py-3 px-3">السلف النشطة</th>
                    <th className="py-3 px-3 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {customers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        لا يوجد عملاء مسجلين
                      </td>
                    </tr>
                  ) : (
                    customers.map((c) => {
                      const hasDebt = (c.total_outstanding || 0) > 0;
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-3 font-bold text-slate-800">
                            <button
                              onClick={() => {
                                setSelectedCustomer(c);
                                setCustomerDetailsModalOpen(true);
                              }}
                              className="hover:text-blue-600 hover:underline flex items-center gap-1.5"
                            >
                              <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-xs">
                                {c.name.charAt(0)}
                              </div>
                              <span>{c.name}</span>
                            </button>
                          </td>
                          <td className="py-3 px-3 text-slate-500 font-mono">{c.phone || '-'}</td>
                          <td className="py-3 px-3 text-slate-700">
                            {formatCurrency(c.total_principal || 0)}
                          </td>
                          <td className="py-3 px-3 text-amber-600 font-bold">
                            {formatCurrency(c.total_fees || 0)}
                          </td>
                          <td className="py-3 px-3 font-black">
                            <span className={hasDebt ? 'text-rose-600' : 'text-slate-400'}>
                              {formatCurrency(c.total_outstanding || 0)}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`badge ${c.active_loans ? 'badge-warning' : 'badge-gray'}`}>
                              {c.active_loans || 0} سلفة
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => {
                                  setLoanCustId(c.id);
                                  setLoanModalOpen(true);
                                }}
                                className="btn-primary !py-1 !px-2.5 text-[11px]"
                                title="صرف سلفة لهذا العميل"
                              >
                                <span>+ سلفة</span>
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedCustomer(c);
                                  setCustomerDetailsModalOpen(true);
                                }}
                                className="btn-secondary !py-1 !px-2 text-[11px]"
                                title="عرض كشف الحساب والسلف"
                              >
                                <span>كشف حساب</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Loans Management */}
      {activeTab === 'loans' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {(['active', 'paid', 'all'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setLoanStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                  loanStatusFilter === st
                    ? 'border-blue-600 bg-blue-50 text-blue-700 font-bold'
                    : 'border-slate-200 text-slate-600 bg-white hover:bg-slate-50'
                }`}
              >
                {st === 'active' ? 'السلف القائمة (النشطة)' : st === 'paid' ? 'المسددة بالكامل' : 'الكل'}
              </button>
            ))}
          </div>

          <div className="card">
            {isLoansLoading ? (
              <LoadingSpinner message="جاري تحميل السلف..." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/80 font-bold">
                      <th className="py-3 px-3">رقم</th>
                      <th className="py-3 px-3">العميل</th>
                      <th className="py-3 px-3">أصل السلفة</th>
                      <th className="py-3 px-3">المتبقي من الأصل</th>
                      <th className="py-3 px-3">الرسم اليومي</th>
                      <th className="py-3 px-3">الفوائد المتراكمة</th>
                      <th className="py-3 px-3">إجمالي المسدد</th>
                      <th className="py-3 px-3">إجمالي المطلوب</th>
                      <th className="py-3 px-3">تاريخ البدء</th>
                      <th className="py-3 px-3">الحالة</th>
                      <th className="py-3 px-3 text-center">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {loans.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-10 text-center text-slate-400">
                          لا توجد سلف مسجلة
                        </td>
                      </tr>
                    ) : (
                      loans.map((loan) => {
                        const isPaid = loan.status === 'paid';
                        const totalRequired = loan.remaining_principal + loan.accrued_fees;

                        return (
                          <tr
                            key={loan.id}
                            className={`hover:bg-slate-50/80 transition-colors ${
                              isPaid ? 'bg-slate-50/40 opacity-70' : ''
                            }`}
                          >
                            <td className="py-3 px-3 font-mono font-bold text-slate-500">
                              #{loan.id}
                            </td>
                            <td className="py-3 px-3 font-bold text-slate-800">
                              <div>{loan.customer_name}</div>
                              {loan.customer_phone && (
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {loan.customer_phone}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-slate-800 font-bold">
                              {formatCurrency(loan.original_amount)}
                            </td>
                            <td className="py-3 px-3 font-semibold text-slate-700">
                              {formatCurrency(loan.remaining_principal)}
                            </td>
                            <td className="py-3 px-3">
                              {loan.daily_fee_value > 0 ? (
                                <span className="badge badge-info">
                                  {loan.daily_fee_type === 'percentage'
                                    ? `${loan.daily_fee_value}% يومياً`
                                    : `${loan.daily_fee_value} ج.م / يوم`}
                                </span>
                              ) : (
                                <span className="text-slate-400">بدون فوائد</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-amber-600 font-bold">
                              {formatCurrency(loan.accrued_fees)}
                            </td>
                            <td className="py-3 px-3 text-emerald-600 font-bold">
                              {formatCurrency(loan.total_paid)}
                            </td>
                            <td className="py-3 px-3 font-black text-rose-600">
                              {formatCurrency(totalRequired)}
                            </td>
                            <td className="py-3 px-3 font-mono text-slate-500">
                              {formatDate(loan.loan_start_date)}
                            </td>
                            <td className="py-3 px-3">
                              {isPaid ? (
                                <span className="badge badge-success">مسددة</span>
                              ) : (
                                <span className="badge badge-warning">نشطة</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center">
                              {!isPaid && (
                                <button
                                  onClick={() => {
                                    setSelectedLoan(loan);
                                    setPayTotal(String(totalRequired));
                                    setPayPrincipal(String(loan.remaining_principal));
                                    setPayFee(String(loan.accrued_fees));
                                    setPaymentModalOpen(true);
                                  }}
                                  className="btn-success !py-1 !px-2.5 text-[11px]"
                                  title="سداد سلفة"
                                >
                                  <span>سداد</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Customer Modal */}
      <Modal
        isOpen={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        title="إضافة عميل جديد"
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createCustomerMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم العميل *</label>
            <input
              type="text"
              required
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              placeholder="مثال: محمد أحمد"
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف</label>
            <input
              type="text"
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
              placeholder="010XXXXXXXX"
              className="input-field font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات</label>
            <input
              type="text"
              value={custNotes}
              onChange={(e) => setCustNotes(e.target.value)}
              placeholder="أي تفاصيل إضافية..."
              className="input-field"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCustomerModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={createCustomerMutation.isPending}
              className="btn-primary"
            >
              {createCustomerMutation.isPending ? 'جاري الحفظ...' : 'حفظ العميل'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Loan Modal */}
      <Modal
        isOpen={loanModalOpen}
        onClose={() => setLoanModalOpen(false)}
        title="صرف سلفة جديدة لعميل"
        maxWidth="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!loanCustId || parseFloat(loanAmount) <= 0) {
              toast.error('يرجى اختيار العميل ومبلغ سلفة صحيح');
              return;
            }
            createLoanMutation.mutate();
          }}
          className="space-y-4"
        >
          {/* Customer */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">العميل المستفيد *</label>
            <select
              value={loanCustId}
              onChange={(e) => setLoanCustId(Number(e.target.value))}
              required
              className="input-field"
            >
              <option value="">اختر العميل...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Amount */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              مبلغ السلفة الأصلي (ج.م) *
            </label>
            <input
              type="number"
              step="any"
              min="1"
              required
              value={loanAmount}
              onChange={(e) => setLoanAmount(e.target.value)}
              placeholder="مثال: 1000"
              className="input-field text-lg font-bold"
            />
            <span className="text-[11px] text-slate-400 mt-1 block">
              سيتم تسجيل حركة خروج نقدية من الخزينة تلقائياً بقيمة السلفة
            </span>
          </div>

          {/* Fee parameters */}
          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-3">
            <span className="text-xs font-bold text-slate-800 block">نظام احتساب الرسوم / الفوائد اليومية</span>
            
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">نوع الرسم اليومي</label>
                <select
                  value={dailyFeeType}
                  onChange={(e) => setDailyFeeType(e.target.value as any)}
                  className="input-field text-xs"
                >
                  <option value="fixed">مبلغ ثابت يومياً (ج.م)</option>
                  <option value="percentage">نسبة مئوية يومياً (%)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  قيمة الرسم اليومي {dailyFeeType === 'percentage' ? '(%)' : '(ج.م)'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={dailyFeeValue}
                  onChange={(e) => setDailyFeeValue(e.target.value)}
                  className="input-field text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">أساس حساب الرسم</label>
                <select
                  value={feeBasis}
                  onChange={(e) => setFeeBasis(e.target.value as any)}
                  className="input-field text-xs"
                >
                  <option value="original">من أصل مبلغ السلفة الأصلي</option>
                  <option value="remaining">من المبلغ المتبقي بعد السداد</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ بدء احتساب الرسم</label>
                <input
                  type="date"
                  value={feeStartDate}
                  onChange={(e) => setFeeStartDate(e.target.value)}
                  className="input-field text-xs font-mono"
                />
              </div>
            </div>
          </div>

          {/* Loan Date & Notes */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">تاريخ صرف السلفة</label>
              <input
                type="date"
                value={loanStartDate}
                onChange={(e) => setLoanStartDate(e.target.value)}
                className="input-field text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات إضافية</label>
              <input
                type="text"
                value={loanNotes}
                onChange={(e) => setLoanNotes(e.target.value)}
                placeholder="تفاصيل الضمانات..."
                className="input-field text-xs"
              />
            </div>
          </div>

          {/* Admin Password Field */}
          <div className="bg-amber-50/80 p-3 rounded-xl border border-amber-200">
            <label className="block text-xs font-bold text-amber-900 mb-1 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              <span>كلمة مرور المدير لتأكيد صرف السلفة * (خاص بالإدارة)</span>
            </label>
            <input
              type="password"
              required
              value={loanAdminPassword}
              onChange={(e) => setLoanAdminPassword(e.target.value)}
              placeholder="أدخل كلمة مرور الإدارة لتأكيد صرف السلفة..."
              className="input-field text-xs bg-white font-mono"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setLoanModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={createLoanMutation.isPending}
              className="btn-primary"
            >
              {createLoanMutation.isPending ? 'جاري الصرف...' : 'تأكيد صرف السلفة'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Payment Modal with Admin Password Protection */}
      <AdminLoanPayModal
        isOpen={paymentModalOpen}
        onClose={() => {
          setPaymentModalOpen(false);
          setSelectedLoan(null);
        }}
        defaultLoanId={selectedLoan?.id}
      />

      {/* Customer Profile & History Modal */}
      <Modal
        isOpen={customerDetailsModalOpen}
        onClose={() => setCustomerDetailsModalOpen(false)}
        title={`ملف العميل: ${selectedCustomer?.name}`}
        maxWidth="xl"
      >
        <div className="space-y-6">
          {/* Customer stats */}
          <div className="grid grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-100 rounded-xl text-center">
            <div>
              <span className="text-xs text-slate-500 block">إجمالي المستحق</span>
              <strong className="text-lg font-black text-rose-600 block mt-0.5">
                {formatCurrency(selectedCustomer?.total_outstanding)}
              </strong>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">رقم الهاتف</span>
              <strong className="text-sm font-bold text-slate-800 block mt-0.5 font-mono">
                {selectedCustomer?.phone || 'غير مسجل'}
              </strong>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">تاريخ التسجيل</span>
              <strong className="text-xs font-medium text-slate-600 block mt-0.5">
                {formatDate(selectedCustomer?.created_at)}
              </strong>
            </div>
          </div>

          {/* Customer Loans History */}
          <div>
            <h4 className="text-sm font-bold text-slate-800 mb-2">سجل سلف العميل</h4>
            <div className="border border-slate-100 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">رقم</th>
                    <th className="py-2 px-3">أصل السلفة</th>
                    <th className="py-2 px-3">المتبقي</th>
                    <th className="py-2 px-3">الفوائد</th>
                    <th className="py-2 px-3">تاريخ الصرف</th>
                    <th className="py-2 px-3">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {customerDetails?.loans?.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-slate-400">
                        لا توجد سلف سابقة لهذا العميل
                      </td>
                    </tr>
                  ) : (
                    customerDetails?.loans?.map((l: Loan) => (
                      <tr key={l.id}>
                        <td className="py-2 px-3 font-mono">#{l.id}</td>
                        <td className="py-2 px-3 font-bold">{formatCurrency(l.original_amount)}</td>
                        <td className="py-2 px-3 text-slate-700 font-bold">{formatCurrency(l.remaining_principal)}</td>
                        <td className="py-2 px-3 text-amber-600 font-bold">{formatCurrency(l.accrued_fees)}</td>
                        <td className="py-2 px-3 font-mono">{formatDate(l.loan_start_date)}</td>
                        <td className="py-2 px-3">
                          <span className={`badge ${l.status === 'paid' ? 'badge-success' : 'badge-warning'}`}>
                            {l.status === 'paid' ? 'مسددة' : 'نشطة'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Customer Payments History */}
          <div>
            <h4 className="text-sm font-bold text-slate-800 mb-2">سجل مدفوعات العميل</h4>
            <div className="border border-slate-100 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">التاريخ</th>
                    <th className="py-2 px-3">إجمالي المسدد</th>
                    <th className="py-2 px-3">من الأصل</th>
                    <th className="py-2 px-3">من الفوائد</th>
                    <th className="py-2 px-3">ملاحظات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {customerDetails?.payments?.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-400">
                        لا توجد مدفوعات مسجلة
                      </td>
                    </tr>
                  ) : (
                    customerDetails?.payments?.map((p: LoanPayment) => (
                      <tr key={p.id}>
                        <td className="py-2 px-3 font-mono">{formatDate(p.payment_date, true)}</td>
                        <td className="py-2 px-3 text-emerald-600 font-bold">
                          +{formatCurrency(p.total_payment)}
                        </td>
                        <td className="py-2 px-3">{formatCurrency(p.principal_portion)}</td>
                        <td className="py-2 px-3 text-amber-600">{formatCurrency(p.fee_portion)}</td>
                        <td className="py-2 px-3 text-slate-500">{p.notes || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
