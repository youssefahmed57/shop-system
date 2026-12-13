import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Receipt,
  Plus,
  Trash2,
  Calendar,
  DollarSign,
  Download,
  Filter,
  Search,
  RotateCcw
} from 'lucide-react';
import { api } from '../lib/api';
import { Expense } from '../types';
import {
  formatCurrency,
  formatDate,
  EXPENSE_CATEGORIES,
  exportTableToExcel
} from '../lib/utils';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Pagination } from '../components/common/Pagination';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import toast from 'react-hot-toast';
import dayjs from 'dayjs';

export const ExpensesPage: React.FC = () => {
  const queryClient = useQueryClient();

  // Filters state
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState<Expense | null>(null);

  // Form state
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('general');
  const [expenseDate, setExpenseDate] = useState(dayjs().format('YYYY-MM-DD'));

  // Fetch expenses
  const { data, isLoading } = useQuery({
    queryKey: ['expenses', categoryFilter, dateFrom, dateTo, search, page],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (categoryFilter !== 'all') params.append('category', categoryFilter);
      if (dateFrom) params.append('date_from', dateFrom);
      if (dateTo) params.append('date_to', dateTo);
      if (search) params.append('search', search);
      params.append('page', String(page));
      params.append('limit', '30');

      return (await api.get(`/expenses?${params.toString()}`)).data;
    },
  });

  // Create mutation
  const createMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/expenses', {
          description: description.trim(),
          amount: parseFloat(amount),
          category,
          expense_date: expenseDate,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success('تم تسجيل المصروف وخصمه من الخزينة بنجاح');
      setCreateModalOpen(false);
      setDescription('');
      setAmount('');
      setCategory('general');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل تسجيل المصروف'),
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!selectedExpense) return;
      return (await api.delete(`/expenses/${selectedExpense.id}`)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success('تم حذف المصروف بنجاح');
      setDeleteModalOpen(false);
      setSelectedExpense(null);
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل حذف المصروف'),
  });

  const handleExportExcel = () => {
    const list = data?.expenses || [];
    if (list.length === 0) {
      toast.error('لا توجد مصروفات لتصديرها');
      return;
    }

    const exportData = list.map((e: Expense) => ({
      'رقم': e.id,
      'التاريخ': e.expense_date,
      'التصنيف': EXPENSE_CATEGORIES[e.category] || e.category,
      'المبلغ': e.amount,
      'الوصف والبيان': e.description,
      'المسؤول': e.created_by_name || 'المدير',
    }));

    exportTableToExcel(exportData, `expenses_${new Date().toISOString().substring(0, 10)}`);
    toast.success('تم تصدير ملف المصروفات بنجاح');
  };

  const resetFilters = () => {
    setCategoryFilter('all');
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setPage(1);
  };

  const expenses = data?.expenses || [];
  const totalAmount = data?.totalAmount || 0;
  const total = data?.total || 0;
  const pages = data?.pages || 1;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-800">مصروفات المحل والتشغيل</h2>
          <p className="text-xs text-slate-500 mt-1">
            تسجيل مصروفات الإيجار، الكهرباء، البوفيه، الرواتب واحتساب تأثيرها على الأرباح الصافية
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={handleExportExcel} className="btn-secondary !py-2 !px-3 text-xs">
            <Download className="w-4 h-4 text-emerald-600" />
            <span>تصدير Excel</span>
          </button>

          <button
            onClick={() => setCreateModalOpen(true)}
            className="btn-primary !py-2 !px-4 text-xs sm:text-sm font-bold shadow-md shadow-blue-600/20"
          >
            <Plus className="w-4 h-4" />
            <span>تسجيل مصروف جديد</span>
          </button>
        </div>
      </div>

      {/* KPI Card */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card bg-rose-50/50 border-rose-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">إجمالي المصروفات بالفترة</span>
            <Receipt className="w-5 h-5 text-rose-600" />
          </div>
          <span className="text-2xl font-black text-rose-700 block mt-2">
            {formatCurrency(totalAmount)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">إجمالي {total} إيصال مصروف</span>
        </div>
      </div>

      {/* Filters Card */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Filter className="w-4 h-4 text-blue-600" />
            <span>تصفية المصروفات</span>
          </span>
          <button
            onClick={resetFilters}
            className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة ضبط</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">بند المصروف</label>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="input-field text-xs"
            >
              <option value="all">كل البنود</option>
              {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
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

      {/* Expenses Table */}
      <div className="card">
        {isLoading ? (
          <LoadingSpinner message="جاري جلب المصروفات..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600 bg-slate-50/80 font-bold">
                  <th className="py-3 px-3">رقم</th>
                  <th className="py-3 px-3">التاريخ</th>
                  <th className="py-3 px-3">البند / التصنيف</th>
                  <th className="py-3 px-3">المبلغ</th>
                  <th className="py-3 px-3">البيان والتفاصيل</th>
                  <th className="py-3 px-3">المسؤول</th>
                  <th className="py-3 px-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      لا توجد مصروفات مسجلة
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp: Expense) => (
                    <tr key={exp.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-slate-500">#{exp.id}</td>
                      <td className="py-3 px-3 font-mono text-slate-500">
                        {formatDate(exp.expense_date)}
                      </td>
                      <td className="py-3 px-3">
                        <span className="badge badge-gray font-semibold">
                          {EXPENSE_CATEGORIES[exp.category] || exp.category}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-black text-rose-700 text-sm">
                        {formatCurrency(exp.amount)}
                      </td>
                      <td className="py-3 px-3 text-slate-700">{exp.description}</td>
                      <td className="py-3 px-3 text-slate-400">{exp.created_by_name || 'المدير'}</td>
                      <td className="py-3 px-3 text-center">
                        <button
                          onClick={() => {
                            setSelectedExpense(exp);
                            setDeleteModalOpen(true);
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          title="حذف المصروف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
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

      {/* Add Expense Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="تسجيل مصروف تشغيل جديد"
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!amount || parseFloat(amount) <= 0 || !description.trim()) {
              toast.error('يرجى ملء جميع الحقول بمبلغ صحيح');
              return;
            }
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">بند المصروف *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="input-field"
            >
              {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (ج.م) *</label>
            <input
              type="number"
              step="any"
              min="0.5"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="مثال: 150"
              className="input-field text-lg font-bold"
            />
            <span className="text-[11px] text-slate-400 mt-1 block">
              سيتم خصم هذا المبلغ من الخزينة تلقائياً
            </span>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">البيان والوصف *</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="مثال: فاتورة كهرباء، شاي وسكر..."
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">التاريخ</label>
            <input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="input-field font-mono text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="btn-secondary"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="btn-primary"
            >
              {createMutation.isPending ? 'جاري الحفظ...' : 'تأكيد وحفظ المصروف'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={() => deleteMutation.mutate()}
        title="تأكيد حذف المصروف"
        message={`هل أنت متأكد من حذف المصروف بقيمة "${selectedExpense?.amount} ج.م" (${selectedExpense?.description})؟`}
        confirmText="نعم، حذف"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
};
