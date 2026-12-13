import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Plus,
  Filter,
  Download,
  Printer,
  Search,
  RotateCcw,
  Edit2,
  XCircle,
  TrendingUp,
  DollarSign,
  Smartphone,
  Calendar,
  AlertTriangle
} from 'lucide-react';
import { api } from '../lib/api';
import { Transaction, Machine, ServiceType, PaymentMethod, Wallet } from '../types';
import {
  SERVICE_MAP,
  PAYMENT_METHODS_MAP,
  formatCurrency,
  formatDate,
  exportTableToExcel,
  printHtmlSection
} from '../lib/utils';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Pagination } from '../components/common/Pagination';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { QuickTransactionModal } from '../components/transactions/QuickTransactionModal';
import { WalletOperationModal } from '../components/transactions/WalletOperationModal';
import toast from 'react-hot-toast';
import { CheckCircle2, Clock } from 'lucide-react';

export const TransactionsPage: React.FC = () => {
  const queryClient = useQueryClient();

  // Filters state
  const [machineId, setMachineId] = useState<string>('');
  const [serviceType, setServiceType] = useState<string>('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('');
  const [isCollectedFilter, setIsCollectedFilter] = useState<string>('all');
  const [status, setStatus] = useState<string>('active');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [walletOpModalOpen, setWalletOpModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [collectModalOpen, setCollectModalOpen] = useState(false);

  // Selected transaction for edit/cancel/collect
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Collect modal state
  const [collectPaymentMethod, setCollectPaymentMethod] = useState<PaymentMethod>('cash');
  const [collectWalletId, setCollectWalletId] = useState<number | ''>('');
  const [collectNotes, setCollectNotes] = useState<string>('');

  // Edit form state
  const [editMachineId, setEditMachineId] = useState<number>(1);
  const [editServiceType, setEditServiceType] = useState<ServiceType>('vodafone_cash');
  const [editCustomerAmount, setEditCustomerAmount] = useState('');
  const [editMachineAmount, setEditMachineAmount] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Fetch machines for dropdown
  const { data: machines = [] } = useQuery<Machine[]>({
    queryKey: ['machines'],
    queryFn: async () => (await api.get('/machines')).data,
  });

  // Fetch wallets for collection
  const { data: wallets = [] } = useQuery<Wallet[]>({
    queryKey: ['wallets'],
    queryFn: async () => (await api.get('/wallets')).data,
  });

  // Fetch transactions list
  const { data, isLoading } = useQuery({
    queryKey: ['transactions', machineId, serviceType, paymentMethodFilter, isCollectedFilter, status, dateFrom, dateTo, search, page],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (machineId) params.append('machine_id', machineId);
      if (serviceType) params.append('service_type', serviceType);
      if (paymentMethodFilter) params.append('payment_method', paymentMethodFilter);
      if (isCollectedFilter !== 'all') params.append('is_collected', isCollectedFilter);
      if (status) params.append('status', status);
      if (dateFrom) params.append('date_from', dateFrom);
      if (dateTo) params.append('date_to', dateTo);
      if (search) params.append('search', search);
      params.append('page', String(page));
      params.append('limit', '30');

      return (await api.get(`/transactions?${params.toString()}`)).data;
    },
  });

  // Fetch summary stats
  const { data: stats } = useQuery({
    queryKey: ['transactions-stats', machineId, dateFrom, dateTo],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (machineId) params.append('machine_id', machineId);
      if (dateFrom) params.append('date_from', dateFrom);
      if (dateTo) params.append('date_to', dateTo);
      return (await api.get(`/transactions/stats?${params.toString()}`)).data;
    },
  });

  // Cancel transaction mutation
  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTx) return;
      return (
        await api.post(`/transactions/${selectedTx.id}/cancel`, {
          reason: cancelReason.trim() || undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['transactions-stats'] });
      queryClient.invalidateQueries({ queryKey: ['machines'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('تم إلغاء المعاملة واسترجاع رصيد الماكينة بنجاح');
      setCancelModalOpen(false);
      setSelectedTx(null);
      setCancelReason('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل إلغاء المعاملة'),
  });

  // Edit transaction mutation
  const editMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTx) return;
      return (
        await api.put(`/transactions/${selectedTx.id}`, {
          machine_id: Number(editMachineId),
          service_type: editServiceType,
          customer_amount: parseFloat(editCustomerAmount),
          machine_amount: parseFloat(editMachineAmount),
          notes: editNotes.trim() || undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['transactions-stats'] });
      queryClient.invalidateQueries({ queryKey: ['machines'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('تم تحديث المعاملة وتعديل أرصدة الماكينة بنجاح');
      setEditModalOpen(false);
      setSelectedTx(null);
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل تعديل المعاملة'),
  });

  // Collect transaction mutation
  const collectMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTx) return;
      return (
        await api.post(`/transactions/${selectedTx.id}/collect`, {
          payment_method: collectPaymentMethod,
          wallet_id: (collectPaymentMethod === 'vodafone_cash' || collectPaymentMethod === 'instapay') && collectWalletId
            ? Number(collectWalletId)
            : undefined,
          notes: collectNotes.trim() || undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['transactions-stats'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success('تم تحصيل المعاملة وإيداع المبلغ بنجاح!');
      setCollectModalOpen(false);
      setSelectedTx(null);
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل تحصيل المعاملة'),
  });

  const handleOpenCollect = (tx: Transaction) => {
    setSelectedTx(tx);
    setCollectPaymentMethod('cash');
    setCollectWalletId('');
    setCollectNotes('');
    setCollectModalOpen(true);
  };

  const handleOpenEdit = (tx: Transaction) => {
    setSelectedTx(tx);
    setEditMachineId(tx.machine_id);
    setEditServiceType(tx.service_type);
    setEditCustomerAmount(String(tx.customer_amount));
    setEditMachineAmount(String(tx.machine_amount));
    setEditNotes(tx.notes || '');
    setEditModalOpen(true);
  };

  const handleOpenCancel = (tx: Transaction) => {
    setSelectedTx(tx);
    setCancelReason('');
    setCancelModalOpen(true);
  };

  const handleExportExcel = () => {
    const txList = data?.transactions || [];
    if (txList.length === 0) {
      toast.error('لا توجد بيانات لتصديرها');
      return;
    }

    const exportData = txList.map((t: Transaction) => ({
      'رقم المعاملة': t.id,
      'الماكينة': t.machine_name,
      'الخدمة': SERVICE_MAP[t.service_type]?.label || t.service_type,
      'المبلغ من العميل': t.customer_amount,
      'المبلغ المسحوب': t.machine_amount,
      'صافي الربح': t.net_profit,
      'الحالة': t.status === 'active' ? 'نشطة' : 'ملغية',
      'التاريخ': t.transaction_date,
      'الملاحظات': t.notes || '',
    }));

    exportTableToExcel(exportData, `transactions_${new Date().toISOString().substring(0, 10)}`);
    toast.success('تم تصدير ملف الإكسيل بنجاح');
  };

  const resetFilters = () => {
    setMachineId('');
    setServiceType('');
    setPaymentMethodFilter('');
    setIsCollectedFilter('all');
    setStatus('active');
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setPage(1);
  };

  const transactions = data?.transactions || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-800">سجل المعاملات والعمليات</h2>
          <p className="text-xs text-slate-500 mt-1">
            تسجيل ومتابعة عمليات الشحن، التحويلات، الفواتير، وحساب الأرباح الفورية
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={handleExportExcel} className="btn-secondary !py-2 !px-3 text-xs">
            <Download className="w-4 h-4 text-emerald-600" />
            <span>تصدير Excel</span>
          </button>

          <button
            onClick={() => printHtmlSection('transactions-print-table')}
            className="btn-secondary !py-2 !px-3 text-xs"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>طباعة</span>
          </button>

          <button
            onClick={() => setWalletOpModalOpen(true)}
            className="btn-secondary !py-2 !px-3 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200"
          >
            <Smartphone className="w-4 h-4 text-rose-600" />
            <span>عمليات المحافظ والكاش</span>
          </button>

          <button
            onClick={() => setCreateModalOpen(true)}
            className="btn-primary !py-2 !px-4 text-xs sm:text-sm font-bold shadow-md shadow-blue-600/20"
          >
            <Plus className="w-4 h-4" />
            <span>معاملة ماكينة جديدة</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="card !p-4 bg-blue-50/50 border-blue-100">
            <span className="text-xs font-semibold text-slate-500 block">إجمالي المقبوض من العملاء</span>
            <span className="text-lg font-black text-blue-700 block mt-1">
              {formatCurrency(stats.total_customer_amount)}
            </span>
          </div>

          <div className="card !p-4 bg-slate-50 border-slate-200">
            <span className="text-xs font-semibold text-slate-500 block">إجمالي المسحوب من الماكينات</span>
            <span className="text-lg font-black text-slate-800 block mt-1">
              {formatCurrency(stats.total_machine_amount)}
            </span>
          </div>

          <div className="card !p-4 bg-emerald-50/50 border-emerald-100">
            <span className="text-xs font-semibold text-slate-500 block">صافي أرباح العمليات</span>
            <span className="text-lg font-black text-emerald-700 block mt-1">
              +{formatCurrency(stats.total_profit)}
            </span>
          </div>

          <div className="card !p-4 bg-purple-50/50 border-purple-100">
            <span className="text-xs font-semibold text-slate-500 block">عدد المعاملات المنفذة</span>
            <span className="text-lg font-black text-purple-700 block mt-1">
              {stats.count || 0} معاملة
            </span>
          </div>
        </div>
      )}

      {/* Filter Bar Card */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Filter className="w-4 h-4 text-blue-600" />
            <span>تصفية وبحث المعاملات</span>
          </span>
          <button
            onClick={resetFilters}
            className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة ضبط</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {/* Machine filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">الماكينة</label>
            <select
              value={machineId}
              onChange={(e) => {
                setMachineId(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs"
            >
              <option value="">كل الماكينات</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {/* Service filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">نوع الخدمة</label>
            <select
              value={serviceType}
              onChange={(e) => {
                setServiceType(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs"
            >
              <option value="">كل الخدمات</option>
              {(Object.keys(SERVICE_MAP) as ServiceType[]).map((key) => (
                <option key={key} value={key}>
                  {SERVICE_MAP[key].label}
                </option>
              ))}
            </select>
          </div>

          {/* Payment Method filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">طريقة الدفع</label>
            <select
              value={paymentMethodFilter}
              onChange={(e) => {
                setPaymentMethodFilter(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs"
            >
              <option value="">كل الطرق</option>
              <option value="cash">نقدي (كاش بالخزينة)</option>
              <option value="vodafone_cash">فودافون كاش</option>
              <option value="instapay">إنستاباي</option>
              <option value="visa">فيزا / بنك</option>
              <option value="other">أخرى</option>
            </select>
          </div>

          {/* Collection Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">التحصيل (كاش / آجل)</label>
            <select
              value={isCollectedFilter}
              onChange={(e) => {
                setIsCollectedFilter(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs font-semibold"
            >
              <option value="all">الكل (محصل وآجل)</option>
              <option value="1">محصلة فقط</option>
              <option value="0">آجل / غير محصل (شكك)</option>
            </select>
          </div>

          {/* Status filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">حالة المعاملة</label>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs"
            >
              <option value="active">النشطة فقط</option>
              <option value="cancelled">الملغية فقط</option>
              <option value="all">الكل</option>
            </select>
          </div>

          {/* Date from */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">من تاريخ</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs font-mono"
            />
          </div>

          {/* Date to */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">إلى تاريخ</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs font-mono"
            />
          </div>

          {/* Search notes/service */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">بحث سريع</label>
            <div className="relative">
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="بحث في الملاحظات..."
                className="input-field text-xs pr-8"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5" />
            </div>
          </div>
        </div>
      </div>

      {/* Transactions Table Card */}
      <div className="card">
        {isLoading ? (
          <LoadingSpinner message="جاري جلب المعاملات..." />
        ) : (
          <div id="transactions-print-table" className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/80 font-bold">
                  <th className="py-3 px-3">رقم</th>
                  <th className="py-3 px-3">التاريخ والوقت</th>
                  <th className="py-3 px-3">الماكينة</th>
                  <th className="py-3 px-3">نوع الخدمة</th>
                  <th className="py-3 px-3">طريقة الدفع</th>
                  <th className="py-3 px-3">المبلغ من العميل</th>
                  <th className="py-3 px-3">المسحوب من الماكينة</th>
                  <th className="py-3 px-3">صافي الربح</th>
                  <th className="py-3 px-3">ملاحظات</th>
                  <th className="py-3 px-3">الحالة</th>
                  <th className="py-3 px-3 text-center no-print">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400">
                      لا توجد معاملات مطابقة لمعايير البحث المحددة
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx: Transaction) => {
                    const sInfo = SERVICE_MAP[tx.service_type] || {
                      label: tx.service_type,
                      color: 'text-slate-700',
                      bg: 'bg-slate-50 border-slate-200',
                    };
                    const isCancelled = tx.status === 'cancelled';

                    return (
                      <tr
                        key={tx.id}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          isCancelled ? 'bg-rose-50/30 opacity-75' : ''
                        }`}
                      >
                        <td className="py-3 px-3 font-mono font-bold text-slate-500">#{tx.id}</td>
                        <td className="py-3 px-3 font-mono text-slate-500">
                          {formatDate(tx.transaction_date, true)}
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-800">{tx.machine_name}</td>
                        <td className="py-3 px-3">
                          <span className={`badge ${sInfo.bg} ${sInfo.color}`}>
                            {sInfo.label}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          {(() => {
                            const pMethod = tx.payment_method || 'cash';
                            const pInfo = PAYMENT_METHODS_MAP[pMethod] || {
                              label: pMethod,
                              color: 'text-slate-700',
                              bg: 'bg-slate-50 border-slate-200'
                            };
                            return (
                              <span className={`badge ${pInfo.bg} ${pInfo.color}`}>
                                {pInfo.label}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900">
                          {formatCurrency(tx.customer_amount)}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {formatCurrency(tx.machine_amount)}
                        </td>
                        <td className="py-3 px-3 font-bold">
                          <span
                            className={
                              isCancelled
                                ? 'line-through text-slate-400'
                                : tx.net_profit >= 0
                                ? 'text-emerald-600'
                                : 'text-rose-600'
                            }
                          >
                            +{formatCurrency(tx.net_profit)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-500 max-w-xs truncate" title={tx.notes || ''}>
                          {tx.notes || '-'}
                        </td>
                        <td className="py-3 px-3">
                          {isCancelled ? (
                            <span
                              className="badge badge-danger cursor-help"
                              title={tx.cancel_reason ? `السبب: ${tx.cancel_reason}` : 'ملغية'}
                            >
                              ملغية
                            </span>
                          ) : tx.is_collected === 0 ? (
                            <div className="flex flex-col gap-0.5 items-start">
                              <span className="badge bg-amber-100 text-amber-900 border-amber-300 font-bold">
                                ⏳ آجل / لم يُحصل
                              </span>
                              {tx.debtor_name && (
                                <span className="text-[10px] text-amber-800 font-bold max-w-[110px] truncate" title={tx.debtor_name}>
                                  👤 {tx.debtor_name}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="badge badge-success">محصلة</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center no-print">
                          {!isCancelled && (
                            <div className="flex items-center justify-center gap-1">
                              {tx.is_collected === 0 && (
                                <button
                                  onClick={() => handleOpenCollect(tx)}
                                  className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold flex items-center gap-1 shadow-xs transition-colors"
                                  title="تحصيل المبلغ الآن وإيداعه في الخزينة"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>تحصيل</span>
                                </button>
                              )}
                              <button
                                onClick={() => handleOpenEdit(tx)}
                                className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                title="تعديل المعاملة"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleOpenCancel(tx)}
                                className="p-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                title="إلغاء المعاملة واسترجاع الرصيد"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            <Pagination
              currentPage={page}
              totalPages={pages}
              onPageChange={(p) => setPage(p)}
              totalItems={total}
              limit={30}
            />
          </div>
        )}
      </div>

      {/* Global Quick Transaction Modal */}
      <QuickTransactionModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
      />

      {/* Edit Transaction Modal */}
      <Modal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={`تعديل المعاملة #${selectedTx?.id}`}
        maxWidth="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            editMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الماكينة</label>
            <select
              value={editMachineId}
              onChange={(e) => setEditMachineId(Number(e.target.value))}
              className="input-field"
            >
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نوع الخدمة</label>
            <select
              value={editServiceType}
              onChange={(e) => setEditServiceType(e.target.value as ServiceType)}
              className="input-field"
            >
              {(Object.keys(SERVICE_MAP) as ServiceType[]).map((k) => (
                <option key={k} value={k}>
                  {SERVICE_MAP[k].label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ من العميل</label>
              <input
                type="number"
                step="any"
                required
                value={editCustomerAmount}
                onChange={(e) => setEditCustomerAmount(e.target.value)}
                className="input-field font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">المسحوب من الماكينة</label>
              <input
                type="number"
                step="any"
                required
                value={editMachineAmount}
                onChange={(e) => setEditMachineAmount(e.target.value)}
                className="input-field font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات</label>
            <input
              type="text"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className="input-field"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setEditModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={editMutation.isPending}
              className="btn-primary"
            >
              {editMutation.isPending ? 'جاري الحفظ...' : 'حفظ التعديلات'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cancel Transaction Dialog */}
      <Modal
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title="تأكيد إلغاء المعاملة واسترجاع الرصيد"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs leading-relaxed flex items-start gap-2">
            <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-rose-600" />
            <div>
              سيتم إلغاء المعاملة رقم <strong>#{selectedTx?.id}</strong> وإعادة رصيد قدره{' '}
              <strong>{formatCurrency(selectedTx?.machine_amount)}</strong> تلقائياً إلى{' '}
              <strong>{selectedTx?.machine_name}</strong>.
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              سبب الإلغاء (اختياري)
            </label>
            <textarea
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="مثال: خطأ في رقم الهاتف، فشل الشبكة..."
              className="input-field text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCancelModalOpen(false)}
              className="btn-secondary"
            >
              تراجع
            </button>
            <button
              type="button"
              onClick={() => cancelMutation.mutate()}
              disabled={cancelMutation.isPending}
              className="btn-danger"
            >
              {cancelMutation.isPending ? 'جاري الإلغاء...' : 'تأكيد إلغاء المعاملة'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Collect Deferred Transaction Modal */}
      <Modal
        isOpen={collectModalOpen}
        onClose={() => setCollectModalOpen(false)}
        title={`تحصيل شحن آجل #${selectedTx?.id}`}
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1.5">
            <div className="text-xs font-bold text-amber-900">
              بيانات المعاملة الآجلة:
            </div>
            <div className="flex justify-between text-xs text-amber-800">
              <span>اسم الزبون / المستدين:</span>
              <strong className="text-slate-900">{selectedTx?.debtor_name || 'غير محدد'}</strong>
            </div>
            <div className="flex justify-between text-xs text-amber-800">
              <span>المبلغ المطلوب تحصيله:</span>
              <strong className="text-emerald-700 text-sm font-black">{formatCurrency(selectedTx?.customer_amount)}</strong>
            </div>
            <div className="flex justify-between text-xs text-amber-800">
              <span>الماكينة المسحوب منها سابقاً:</span>
              <span>{selectedTx?.machine_name}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              طريقة استلام المبلغ الآن *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setCollectPaymentMethod('cash')}
                className={`p-2.5 rounded-xl border text-xs font-bold transition-all text-center ${
                  collectPaymentMethod === 'cash'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                💵 نقدي (يدخل الدرج)
              </button>
              <button
                type="button"
                onClick={() => setCollectPaymentMethod('vodafone_cash')}
                className={`p-2.5 rounded-xl border text-xs font-bold transition-all text-center ${
                  collectPaymentMethod === 'vodafone_cash'
                    ? 'border-rose-600 bg-rose-50 text-rose-800 ring-2 ring-rose-500/20'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                📱 فودافون كاش
              </button>
              <button
                type="button"
                onClick={() => setCollectPaymentMethod('instapay')}
                className={`p-2.5 rounded-xl border text-xs font-bold transition-all text-center ${
                  collectPaymentMethod === 'instapay'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-800 ring-2 ring-indigo-500/20'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                ⚡ إنستاباي
              </button>
            </div>
          </div>

          {(collectPaymentMethod === 'vodafone_cash' || collectPaymentMethod === 'instapay') && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                اختر الحساب أو الخط المستلم عليه:
              </label>
              <select
                value={collectWalletId}
                onChange={(e) => setCollectWalletId(Number(e.target.value))}
                className="input-field text-xs"
              >
                <option value="">-- اختر المحفظة --</option>
                {wallets
                  .filter((w) => w.type === collectPaymentMethod)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} - {w.phone_or_handle} (رصيد: {w.balance} ج.م)
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              ملاحظة عند التحصيل (اختياري)
            </label>
            <input
              type="text"
              value={collectNotes}
              onChange={(e) => setCollectNotes(e.target.value)}
              placeholder="مثال: تم السداد كاش يد بيد..."
              className="input-field text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCollectModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={() => collectMutation.mutate()}
              disabled={collectMutation.isPending}
              className="btn-primary"
            >
              {collectMutation.isPending ? 'جاري التحصيل...' : 'تأكيد التحصيل وإيداع المبلغ'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Wallet Operations Modal */}
      <WalletOperationModal
        isOpen={walletOpModalOpen}
        onClose={() => setWalletOpModalOpen(false)}
      />
    </div>
  );
};
