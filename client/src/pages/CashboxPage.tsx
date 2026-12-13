import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Wallet as WalletIcon,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Landmark,
  Plus,
  Filter,
  Download,
  Calendar,
  DollarSign,
  Search,
  RotateCcw,
  Scale,
  Smartphone,
  Zap,
  Edit,
  Trash2,
  PhoneCall,
  History
} from 'lucide-react';
import { api } from '../lib/api';
import { CashboxEntry, Wallet, WalletOperation, WalletOpType } from '../types';
import {
  formatCurrency,
  formatDate,
  CASHBOX_CATEGORIES,
  exportTableToExcel
} from '../lib/utils';
import { Modal } from '../components/common/Modal';
import { Pagination } from '../components/common/Pagination';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { WalletOperationModal } from '../components/transactions/WalletOperationModal';
import toast from 'react-hot-toast';

export const CashboxPage: React.FC = () => {
  const queryClient = useQueryClient();

  // Wallet operations modal
  const [walletOpModalOpen, setWalletOpModalOpen] = useState(false);
  const [defaultWalletOpType, setDefaultWalletOpType] = useState<WalletOpType>('cash_out');

  // Filters state
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [entryType, setEntryType] = useState<'in' | 'out'>('in');
  const [entryCategory, setEntryCategory] = useState('manual_in');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryDescription, setEntryDescription] = useState('');

  // Reconcile modal state
  const [reconcileModalOpen, setReconcileModalOpen] = useState(false);
  const [actualCount, setActualCount] = useState('');
  const [reconcileNotes, setReconcileNotes] = useState('');

  // Wallet management modals
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletModalType, setWalletModalType] = useState<'vodafone_cash' | 'instapay'>('vodafone_cash');
  const [newWalletName, setNewWalletName] = useState('');
  const [newWalletPhone, setNewWalletPhone] = useState('');
  const [newWalletInitialBalance, setNewWalletInitialBalance] = useState('');
  const [newWalletNotes, setNewWalletNotes] = useState('');

  // Adjust wallet balance modal
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [selectedWallet, setSelectedWallet] = useState<Wallet | null>(null);
  const [adjustType, setAdjustType] = useState<'add' | 'subtract'>('add');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustNotes, setAdjustNotes] = useState('');

  // Fetch cashbox entries
  const { data, isLoading } = useQuery({
    queryKey: ['cashbox', typeFilter, categoryFilter, dateFrom, dateTo, search, page],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.append('type', typeFilter);
      if (categoryFilter !== 'all') params.append('category', categoryFilter);
      if (dateFrom) params.append('date_from', dateFrom);
      if (dateTo) params.append('date_to', dateTo);
      if (search) params.append('search', search);
      params.append('page', String(page));
      params.append('limit', '30');

      return (await api.get(`/cashbox?${params.toString()}`)).data;
    },
  });

  // Fetch wallets list
  const { data: wallets = [], isLoading: isWalletsLoading } = useQuery<Wallet[]>({
    queryKey: ['wallets'],
    queryFn: async () => (await api.get('/wallets')).data,
  });

  // Create wallet mutation
  const createWalletMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/wallets', {
          type: walletModalType,
          name: newWalletName.trim(),
          phone_or_handle: newWalletPhone.trim(),
          balance: parseFloat(newWalletInitialBalance) || 0,
          notes: newWalletNotes.trim() || undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      toast.success('تمت إضافة الحساب / الخط بنجاح');
      setWalletModalOpen(false);
      setNewWalletName('');
      setNewWalletPhone('');
      setNewWalletInitialBalance('');
      setNewWalletNotes('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل إضافة المحفظة'),
  });

  // Adjust wallet mutation
  const adjustWalletMutation = useMutation({
    mutationFn: async () => {
      if (!selectedWallet) return;
      return (
        await api.post(`/wallets/${selectedWallet.id}/adjust`, {
          amount: parseFloat(adjustAmount),
          type: adjustType,
          notes: adjustNotes.trim() || undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      toast.success('تم تسوية وتعديل رصيد المحفظة بنجاح');
      setAdjustModalOpen(false);
      setSelectedWallet(null);
      setAdjustAmount('');
      setAdjustNotes('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل تعديل رصيد المحفظة'),
  });

  // Delete wallet mutation
  const deleteWalletMutation = useMutation({
    mutationFn: async (id: number) => {
      return (await api.delete(`/wallets/${id}`)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      toast.success('تم حذف الخط / الحساب');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'لا يمكن حذف المحفظة لوجود معاملات سابقة عليها'),
  });

  // Create manual entry mutation
  const createMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/cashbox', {
          type: entryType,
          category: entryCategory,
          amount: parseFloat(entryAmount),
          description: entryDescription.trim(),
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('تم تسجيل الحركة النقدية في الخزينة بنجاح');
      setModalOpen(false);
      setEntryAmount('');
      setEntryDescription('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل تسجيل الحركة النقدية'),
  });

  // Reconcile cashbox mutation
  const reconcileMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/cashbox/reconcile', {
          actual_amount: parseFloat(actualCount),
          notes: reconcileNotes.trim() || undefined,
        })
      ).data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(res.message || 'تمت مطابقة رصيد الخزينة بنجاح');
      setReconcileModalOpen(false);
      setActualCount('');
      setReconcileNotes('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل مطابقة الخزينة'),
  });

  const handleExportExcel = () => {
    // Fetch recent wallet operations
  const { data: walletOpsData } = useQuery({
    queryKey: ['wallet-operations'],
    queryFn: async () => (await api.get('/wallets/operations/list?limit=10')).data,
  });
  const walletOps = walletOpsData?.operations || [];

  const entries = data?.entries || [];
    if (entries.length === 0) {
      toast.error('لا توجد حركات نقدية لتصديرها');
      return;
    }

    const exportData = entries.map((e: CashboxEntry) => ({
      'رقم الحركة': e.id,
      'التاريخ': e.entry_date,
      'النوع': e.type === 'in' ? 'إيداع' : 'سحب',
      'التصنيف': CASHBOX_CATEGORIES[e.category] || e.category,
      'المبلغ': e.amount,
      'الوصف والبيان': e.description,
      'المسؤول': e.created_by_name || 'المدير',
    }));

    exportTableToExcel(exportData, `cashbox_${new Date().toISOString().substring(0, 10)}`);
    toast.success('تم تصدير سجل الخزينة بنجاح');
  };

  const resetFilters = () => {
    setTypeFilter('all');
    setCategoryFilter('all');
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setPage(1);
  };

  // Fetch recent wallet operations
  const { data: walletOpsData } = useQuery({
    queryKey: ['wallet-operations'],
    queryFn: async () => (await api.get('/wallets/operations/list?limit=10')).data,
  });
  const walletOps = walletOpsData?.operations || [];

  const entries = data?.entries || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;
  const drawerBalance = data?.drawerBalance || 0;
  const totalIn = data?.totalIn || 0;
  const totalOut = data?.totalOut || 0;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-800">حركة الدرج والخزينة</h2>
          <p className="text-xs text-slate-500 mt-1">
            متابعة حركة النقدية الفعلية (كاش)، إيداعات وسحوبات، ومطابقة رصيد الدرج
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={handleExportExcel} className="btn-secondary !py-2 !px-3 text-xs">
            <Download className="w-4 h-4 text-emerald-600" />
            <span>تصدير Excel</span>
          </button>

          <button
            onClick={() => {
              setActualCount(String(drawerBalance));
              setReconcileModalOpen(true);
            }}
            className="btn-secondary !bg-indigo-50 hover:!bg-indigo-100 text-indigo-700 border border-indigo-200 !py-2 !px-3 text-xs font-bold"
          >
            <Scale className="w-4 h-4 text-indigo-600" />
            <span>مطابقة وجرد الخزينة</span>
          </button>

          <button
            onClick={() => {
              setEntryType('in');
              setEntryCategory('manual_in');
              setModalOpen(true);
            }}
            className="btn-primary !py-2 !px-4 text-xs sm:text-sm font-bold shadow-md shadow-blue-600/20"
          >
            <Plus className="w-4 h-4" />
            <span>تسجيل حركة نقدية</span>
          </button>
        </div>
      </div>

      {/* Cashbox KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="card bg-gradient-to-tr from-slate-900 to-blue-950 text-white border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-blue-200">الرصيد الفعلي في الدرج</span>
            <WalletIcon className="w-5 h-5 text-blue-400" />
          </div>
          <span className="text-2xl font-black block mt-2 tracking-tight">
            {formatCurrency(drawerBalance)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">الرصيد التراكمي الفعلي المتاح كاش</span>
        </div>

        <div className="card bg-emerald-50/50 border-emerald-100">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">إجمالي الإيداعات بالفترة</span>
            <ArrowDownLeft className="w-5 h-5 text-emerald-600" />
          </div>
          <span className="text-xl font-black text-emerald-700 block mt-2">
            +{formatCurrency(totalIn)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">تحصيلات وسدادات وإيداعات</span>
        </div>

        <div className="card bg-rose-50/50 border-rose-100">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">إجمالي المسحوبات بالفترة</span>
            <ArrowUpRight className="w-5 h-5 text-rose-600" />
          </div>
          <span className="text-xl font-black text-rose-700 block mt-2">
            -{formatCurrency(totalOut)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">شحن ماكينات، سلف ومصروفات</span>
        </div>

        <div className="card bg-slate-50 border-slate-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">صافي حركة الفترة</span>
            <DollarSign className="w-5 h-5 text-slate-600" />
          </div>
          <span className={`text-xl font-black block mt-2 ${totalIn - totalOut >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {formatCurrency(totalIn - totalOut)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">فارق الإيداع والسحب للفترة المحددة</span>
        </div>
      </div>

      {/* Wallets & Accounts Strip: Multiple Vodafone Cash lines & InstaPay accounts */}
      <div className="card space-y-4 border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-rose-600" />
              <span>محافظ فودافون كاش وحسابات إنستاباي الإلكترونية</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              متابعة أرصدة الخطوط، وسحب وإيداع الكاش من الدرج، والتبديل بين فودافون كاش وإنستاباي
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setDefaultWalletOpType('cash_out');
                setWalletOpModalOpen(true);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>سحب كاش للزبون (Cash Out)</span>
            </button>

            <button
              onClick={() => {
                setDefaultWalletOpType('cash_in');
                setWalletOpModalOpen(true);
              }}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>تحويل كاش لمحفظة (Cash In)</span>
            </button>

            <button
              onClick={() => {
                setDefaultWalletOpType('wallet_to_wallet');
                setWalletOpModalOpen(true);
              }}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>تبديل محافظ</span>
            </button>

            <button
              onClick={() => {
                setDefaultWalletOpType('drawer_transfer');
                setWalletOpModalOpen(true);
              }}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>تغذية الدرج / المحفظة</span>
            </button>

            <button
              onClick={() => {
                setWalletModalType('vodafone_cash');
                setNewWalletName('');
                setNewWalletPhone('');
                setNewWalletInitialBalance('');
                setNewWalletNotes('');
                setWalletModalOpen(true);
              }}
              className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ خط فودافون</span>
            </button>

            <button
              onClick={() => {
                setWalletModalType('instapay');
                setNewWalletName('');
                setNewWalletPhone('');
                setNewWalletInitialBalance('');
                setNewWalletNotes('');
                setWalletModalOpen(true);
              }}
              className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>+ حساب إنستا</span>
            </button>
          </div>
        </div>

        {/* Wallets Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {wallets.map((w) => {
            const isVoda = w.type === 'vodafone_cash';
            return (
              <div
                key={w.id}
                className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                  isVoda
                    ? 'bg-rose-50/40 border-rose-200/80 hover:border-rose-300'
                    : 'bg-indigo-50/40 border-indigo-200/80 hover:border-indigo-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-extrabold px-2 py-0.5 rounded-md ${
                        isVoda ? 'bg-rose-100 text-rose-800' : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {isVoda ? 'فودافون كاش' : 'إنستاباي'}
                    </span>
                    <button
                      onClick={() => {
                        if (confirm(`هل أنت متأكد من حذف ${w.name}؟`)) {
                          deleteWalletMutation.mutate(w.id);
                        }
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                      title="حذف الخط"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <h4 className="font-black text-sm text-slate-800 mt-2">{w.name}</h4>
                  <p className="text-xs font-mono font-bold text-slate-600 mt-0.5">{w.phone_or_handle}</p>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-200/60 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-slate-500 block">الرصيد المتاح:</span>
                    <span
                      className={`text-lg font-black ${
                        isVoda ? 'text-rose-700' : 'text-indigo-700'
                      }`}
                    >
                      {formatCurrency(w.balance)}
                    </span>
                  </div>

                  <button
                    onClick={() => {
                      setSelectedWallet(w);
                      setAdjustType('add');
                      setAdjustAmount('');
                      setAdjustNotes('');
                      setAdjustModalOpen(true);
                    }}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-bold shadow-2xs transition-colors"
                  >
                    تعديل الرصيد
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Recent Wallet Operations Sub-table */}
        {walletOps.length > 0 && (
          <div className="pt-3 border-t border-slate-100">
            <h4 className="text-xs font-black text-slate-700 mb-2 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-blue-600" />
              <span>آخر عمليات وتحويلات المحافظ والدرج</span>
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/70 font-bold">
                    <th className="py-2 px-2.5">الوقت</th>
                    <th className="py-2 px-2.5">نوع العملية</th>
                    <th className="py-2 px-2.5">المبلغ</th>
                    <th className="py-2 px-2.5">العمولة (الربح)</th>
                    <th className="py-2 px-2.5">المحفظة / التفاصيل</th>
                    <th className="py-2 px-2.5">العميل / البيان</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {walletOps.map((op: WalletOperation) => {
                    const isCashOut = op.op_type === 'cash_out';
                    const isCashIn = op.op_type === 'cash_in';
                    const isW2W = op.op_type === 'wallet_to_wallet';
                    return (
                      <tr key={op.id} className="hover:bg-slate-50">
                        <td className="py-2 px-2.5 font-mono text-[11px] text-slate-400">
                          {formatDate(op.operation_date, true)}
                        </td>
                        <td className="py-2 px-2.5 font-bold">
                          {isCashOut && <span className="badge bg-emerald-100 text-emerald-800">سحب كاش للزبون (خرج من الدرج)</span>}
                          {isCashIn && <span className="badge bg-blue-100 text-blue-800">تحويل كاش (دخل الدرج)</span>}
                          {isW2W && <span className="badge bg-indigo-100 text-indigo-800">تبديل محافظ</span>}
                          {op.op_type === 'drawer_transfer' && <span className="badge bg-amber-100 text-amber-800">تغذية داخلية</span>}
                        </td>
                        <td className="py-2 px-2.5 font-bold text-slate-800 font-mono">
                          {formatCurrency(op.amount)}
                        </td>
                        <td className="py-2 px-2.5 font-bold font-mono text-emerald-600">
                          {op.fee > 0 ? `+${formatCurrency(op.fee)}` : '-'}
                        </td>
                        <td className="py-2 px-2.5 text-slate-600 text-[11px]">
                          {isCashOut && `استلام على: ${op.to_wallet_name || ''}`}
                          {isCashIn && `تحويل من: ${op.from_wallet_name || ''}`}
                          {isW2W && `من: ${op.to_wallet_name || ''} إلى: ${op.from_wallet_name || ''}`}
                          {op.op_type === 'drawer_transfer' && (op.notes || 'تسوية الدرج والمحفظة')}
                        </td>
                        <td className="py-2 px-2.5 text-slate-500 text-[11px]">
                          {op.client_name ? `${op.client_name} ` : ''}
                          {op.client_phone ? `(${op.client_phone})` : ''}
                          {!op.client_name && !op.client_phone && (op.notes || '-')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Filters Card */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Filter className="w-4 h-4 text-blue-600" />
            <span>تصفية حركات الخزينة</span>
          </span>
          <button
            onClick={resetFilters}
            className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة ضبط</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">نوع الحركة</label>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs"
            >
              <option value="all">كل الحركات</option>
              <option value="in">إيداع (+)</option>
              <option value="out">سحب (-)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">التصنيف</label>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs"
            >
              <option value="all">كل التصنيفات</option>
              {Object.entries(CASHBOX_CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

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

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">بحث في الوصف</label>
            <div className="relative">
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="بحث..."
                className="input-field text-xs pr-8"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5" />
            </div>
          </div>
        </div>
      </div>

      {/* Entries Table Card */}
      <div className="card">
        {isLoading ? (
          <LoadingSpinner message="جاري جلب حركات الخزينة..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/80 font-bold">
                  <th className="py-3 px-3">رقم</th>
                  <th className="py-3 px-3">التاريخ والوقت</th>
                  <th className="py-3 px-3">النوع</th>
                  <th className="py-3 px-3">التصنيف</th>
                  <th className="py-3 px-3">المبلغ</th>
                  <th className="py-3 px-3">البيان والوصف</th>
                  <th className="py-3 px-3">المسؤول</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      لا توجد حركات نقدية مطابقة
                    </td>
                  </tr>
                ) : (
                  entries.map((entry: CashboxEntry) => {
                    const isIn = entry.type === 'in';
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-slate-500">#{entry.id}</td>
                        <td className="py-3 px-3 font-mono text-slate-500">
                          {formatDate(entry.entry_date, true)}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`badge ${isIn ? 'badge-success' : 'badge-danger'}`}>
                            {isIn ? 'إيداع (+)' : 'سحب (-)'}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-semibold text-slate-700">
                          {CASHBOX_CATEGORIES[entry.category] || entry.category}
                        </td>
                        <td className={`py-3 px-3 font-black text-sm ${isIn ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {isIn ? '+' : '-'}{formatCurrency(entry.amount)}
                        </td>
                        <td className="py-3 px-3 text-slate-600">{entry.description}</td>
                        <td className="py-3 px-3 text-slate-400">{entry.created_by_name || 'المدير'}</td>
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

      {/* Manual Entry Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="تسجيل حركة نقدية يدوية في الخزينة"
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!entryAmount || parseFloat(entryAmount) <= 0 || !entryDescription.trim()) {
              toast.error('يرجى ملء جميع الحقول بمبلغ صحيح');
              return;
            }
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          {/* In / Out toggle */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">نوع الحركة</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEntryType('in');
                  setEntryCategory('manual_in');
                }}
                className={`p-2.5 rounded-xl border text-center font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
                  entryType === 'in'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                <span>إيداع في الخزينة (+)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEntryType('out');
                  setEntryCategory('manual_out');
                }}
                className={`p-2.5 rounded-xl border text-center font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
                  entryType === 'out'
                    ? 'border-rose-600 bg-rose-50 text-rose-700 ring-2 ring-rose-500/20'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ArrowUpRight className="w-4 h-4 text-rose-600" />
                <span>سحب من الخزينة (-)</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (ج.م) *</label>
            <input
              type="number"
              step="any"
              min="1"
              required
              value={entryAmount}
              onChange={(e) => setEntryAmount(e.target.value)}
              placeholder="مثال: 500"
              className="input-field text-lg font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الوصف والبيان *</label>
            <input
              type="text"
              required
              value={entryDescription}
              onChange={(e) => setEntryDescription(e.target.value)}
              placeholder="مثال: توريد مالي، سحب شخصي، عهدة..."
              className="input-field"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="btn-primary"
            >
              {createMutation.isPending ? 'جاري التسجيل...' : 'تأكيد الحركة'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cashbox Reconciliation Modal */}
      <Modal
        isOpen={reconcileModalOpen}
        onClose={() => setReconcileModalOpen(false)}
        title="مطابقة وجرد رصيد الخزينة والدرج"
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const actual = parseFloat(actualCount);
            if (isNaN(actual) || actual < 0) {
              toast.error('يرجى إدخال مبلغ صحيح للرصيد الفعلي');
              return;
            }
            reconcileMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-2">
            <div className="flex justify-between items-center text-slate-600">
              <span>الرصيد الدفتري المسجل بالنظام:</span>
              <span className="font-bold font-mono text-sm text-slate-800">{formatCurrency(drawerBalance)}</span>
            </div>
            <div className="flex justify-between items-center text-slate-600">
              <span>الرصيد الفعلي بعد العدّ:</span>
              <span className="font-bold font-mono text-sm text-blue-700">
                {formatCurrency(parseFloat(actualCount) || 0)}
              </span>
            </div>
            <div className="border-t border-slate-200 pt-2 flex justify-between items-center font-bold">
              <span>الفارق (التسوية):</span>
              {(() => {
                const diff = (parseFloat(actualCount) || 0) - drawerBalance;
                if (Math.abs(diff) < 0.01) {
                  return <span className="text-emerald-600">مطابق تماماً (0 ج.م)</span>;
                } else if (diff > 0) {
                  return <span className="text-emerald-700 font-mono">+{formatCurrency(diff)} (فائض/زيادة)</span>;
                } else {
                  return <span className="text-rose-700 font-mono">{formatCurrency(diff)} (عجز/نقص)</span>;
                }
              })()}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              إجمالي النقدية الفعلية الموجودة بالدرج (ج.م) *
            </label>
            <input
              type="number"
              step="any"
              min="0"
              required
              value={actualCount}
              onChange={(e) => setActualCount(e.target.value)}
              placeholder="المبلغ الفعلي بالدرج"
              className="input-field text-lg font-bold text-blue-700 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات الجرد والتسوية (اختياري)</label>
            <input
              type="text"
              value={reconcileNotes}
              onChange={(e) => setReconcileNotes(e.target.value)}
              placeholder="مثال: جرد نهاية اليوم، عهدة صباحية..."
              className="input-field"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setReconcileModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={reconcileMutation.isPending}
              className="btn-primary !bg-indigo-600 hover:!bg-indigo-700"
            >
              <Scale className="w-4 h-4" />
              <span>{reconcileMutation.isPending ? 'جاري المطابقة...' : 'تأكيد وحفظ الجرد'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Wallet Modal */}
      <Modal
        isOpen={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        title={walletModalType === 'vodafone_cash' ? 'إضافة خط فودافون كاش جديد' : 'إضافة حساب إنستاباي جديد'}
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createWalletMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              اسم مميز للخط / الحساب *
            </label>
            <input
              type="text"
              required
              value={newWalletName}
              onChange={(e) => setNewWalletName(e.target.value)}
              placeholder={walletModalType === 'vodafone_cash' ? 'مثال: فودافون كاش 2 (خط المحل)' : 'مثال: إنستاباي المحل الرئيسي'}
              className="input-field text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {walletModalType === 'vodafone_cash' ? 'رقم الهاتف *' : 'اسم المستخدم أو المعرف أو الرقم *'}
            </label>
            <input
              type="text"
              required
              value={newWalletPhone}
              onChange={(e) => setNewWalletPhone(e.target.value)}
              placeholder={walletModalType === 'vodafone_cash' ? '010XXXXXXXX' : 'username@instapay'}
              className="input-field text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              الرصيد الافتتاحي الحالي (ج.م)
            </label>
            <input
              type="number"
              step="any"
              min="0"
              value={newWalletInitialBalance}
              onChange={(e) => setNewWalletInitialBalance(e.target.value)}
              placeholder="0.00"
              className="input-field text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات (اختياري)</label>
            <input
              type="text"
              value={newWalletNotes}
              onChange={(e) => setNewWalletNotes(e.target.value)}
              placeholder="مثال: باسم فلان، هاتف سامسونج..."
              className="input-field text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setWalletModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={createWalletMutation.isPending}
              className="btn-primary"
            >
              {createWalletMutation.isPending ? 'جاري الحفظ...' : 'حفظ الخط / الحساب'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust Wallet Balance Modal */}
      <Modal
        isOpen={adjustModalOpen}
        onClose={() => setAdjustModalOpen(false)}
        title={`تعديل وتسوية رصيد: ${selectedWallet?.name}`}
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjustWalletMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
            <span className="text-slate-600">الرصيد الحالي بالمحفظة:</span>
            <strong className="text-sm font-black text-slate-900 font-mono">
              {formatCurrency(selectedWallet?.balance || 0)}
            </strong>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نوع العملية *</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAdjustType('add')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  adjustType === 'add'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                <span>إيداع / زيادة رصيد (+)</span>
              </button>

              <button
                type="button"
                onClick={() => setAdjustType('subtract')}
                className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  adjustType === 'subtract'
                    ? 'border-rose-600 bg-rose-50 text-rose-800 ring-2 ring-rose-500/20'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ArrowUpRight className="w-4 h-4 text-rose-600" />
                <span>سحب / خصم رصيد (-)</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (ج.م) *</label>
            <input
              type="number"
              step="any"
              min="0.1"
              required
              value={adjustAmount}
              onChange={(e) => setAdjustAmount(e.target.value)}
              placeholder="0.00"
              className="input-field text-base font-bold font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">سبب التعديل أو البيان *</label>
            <input
              type="text"
              required
              value={adjustNotes}
              onChange={(e) => setAdjustNotes(e.target.value)}
              placeholder="مثال: تحويل خارجي، عمولة بنك، كاش أوت..."
              className="input-field text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setAdjustModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={adjustWalletMutation.isPending}
              className="btn-primary"
            >
              {adjustWalletMutation.isPending ? 'جاري الحفظ...' : 'تأكيد التسوية'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Wallet Operations Modal */}
      <WalletOperationModal
        isOpen={walletOpModalOpen}
        onClose={() => setWalletOpModalOpen(false)}
        defaultOpType={defaultWalletOpType}
      />
    </div>
  );
};
