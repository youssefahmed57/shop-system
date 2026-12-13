import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Smartphone,
  Plus,
  RefreshCw,
  Edit2,
  History,
  TrendingUp,
  ArrowDownCircle,
  Clock,
  ShieldCheck,
  CheckCircle2
} from 'lucide-react';
import { api } from '../lib/api';
import { Machine, MachineReplenishment, MachineAudit } from '../types';
import { formatCurrency, formatDate } from '../lib/utils';
import { Modal } from '../components/common/Modal';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { AdminReplenishModal } from '../components/common/AdminReplenishModal';
import toast from 'react-hot-toast';

export const MachinesPage: React.FC = () => {
  const queryClient = useQueryClient();

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [replenishModalOpen, setReplenishModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);

  // Selected machine
  const [activeMachine, setActiveMachine] = useState<Machine | null>(null);

  // Form states
  const [newName, setNewName] = useState('');
  const [newOpeningBalance, setNewOpeningBalance] = useState('');
  const [replenishAmount, setReplenishAmount] = useState('');
  const [replenishNotes, setReplenishNotes] = useState('');
  const [editName, setEditName] = useState('');
  const [editOpeningBalance, setEditOpeningBalance] = useState('');

  // Fetch machines
  const { data: machines = [], isLoading } = useQuery<Machine[]>({
    queryKey: ['machines'],
    queryFn: async () => (await api.get('/machines')).data,
  });

  // Fetch machine history when history modal open
  const { data: machineDetails, isLoading: isDetailsLoading } = useQuery({
    queryKey: ['machine-details', activeMachine?.id],
    queryFn: async () => (await api.get(`/machines/${activeMachine!.id}`)).data,
    enabled: !!activeMachine && historyModalOpen,
  });

  // Fetch audit log
  const { data: auditLogs = [], isLoading: isAuditLoading } = useQuery<MachineAudit[]>({
    queryKey: ['machine-audit', activeMachine?.id],
    queryFn: async () => (await api.get(`/machines/${activeMachine!.id}/audit`)).data,
    enabled: !!activeMachine && historyModalOpen,
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/machines', {
          name: newName.trim(),
          opening_balance: parseFloat(newOpeningBalance) || 0,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['machines'] });
      toast.success('تمت إضافة الماكينة الجديدة بنجاح');
      setCreateModalOpen(false);
      setNewName('');
      setNewOpeningBalance('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل إضافة الماكينة'),
  });

  const replenishMutation = useMutation({
    mutationFn: async () => {
      if (!activeMachine) return;
      return (
        await api.post(`/machines/${activeMachine.id}/replenish`, {
          amount: parseFloat(replenishAmount),
          notes: replenishNotes.trim() || undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['machines'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('تم شحن رصيد الماكينة بنجاح وتسجيل السحب من الخزينة');
      setReplenishModalOpen(false);
      setReplenishAmount('');
      setReplenishNotes('');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل شحن الماكينة'),
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!activeMachine) return;
      return (
        await api.put(`/machines/${activeMachine.id}`, {
          name: editName.trim() || undefined,
          opening_balance:
            editOpeningBalance !== '' ? parseFloat(editOpeningBalance) : undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['machines'] });
      toast.success('تم تحديث بيانات الماكينة وتسجيل التعديل في سجل التدقيق');
      setEditModalOpen(false);
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل تحديث الماكينة'),
  });

  if (isLoading) {
    return <LoadingSpinner message="جاري تحميل بيانات الماكينات..." size="lg" />;
  }

  const totalBalances = machines.reduce((s, m) => s + (m.current_balance || 0), 0);
  const totalProfits = machines.reduce((s, m) => s + (m.total_profit || 0), 0);
  const totalWithdrawn = machines.reduce((s, m) => s + (m.total_withdrawn || 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-800">ماكينات الدفع والخدمات</h2>
          <p className="text-xs text-slate-500 mt-1">
            إدارة أرصدة ماكينات فوري وأمان وكاش، شحن الرصيد ومتابعة المسحوبات والأرباح
          </p>
        </div>

        <button
          onClick={() => setCreateModalOpen(true)}
          className="btn-primary !py-2 !px-4 text-xs sm:text-sm font-bold shadow-md shadow-blue-600/20"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة ماكينة جديدة</span>
        </button>
      </div>

      {/* Aggregate Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card flex items-center gap-4 bg-gradient-to-tr from-blue-50 to-indigo-50/50 border-blue-100">
          <div className="p-3 bg-blue-600 text-white rounded-xl shadow-md">
            <Smartphone className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">إجمالي الأرصدة المتاحة</span>
            <h4 className="text-xl font-black text-slate-900">{formatCurrency(totalBalances)}</h4>
          </div>
        </div>

        <div className="card flex items-center gap-4 bg-gradient-to-tr from-emerald-50 to-teal-50/50 border-emerald-100">
          <div className="p-3 bg-emerald-600 text-white rounded-xl shadow-md">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">إجمالي أرباح الماكينات</span>
            <h4 className="text-xl font-black text-emerald-700">{formatCurrency(totalProfits)}</h4>
          </div>
        </div>

        <div className="card flex items-center gap-4 bg-gradient-to-tr from-slate-50 to-gray-50 border-slate-200">
          <div className="p-3 bg-slate-700 text-white rounded-xl shadow-md">
            <ArrowDownCircle className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs font-semibold text-slate-500">إجمالي المسحوبات الكلية</span>
            <h4 className="text-xl font-black text-slate-800">{formatCurrency(totalWithdrawn)}</h4>
          </div>
        </div>
      </div>

      {/* Machines Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {machines.map((machine) => (
          <div
            key={machine.id}
            className="card card-hover flex flex-col justify-between border-slate-200 relative overflow-hidden"
          >
            <div className="space-y-4">
              {/* Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-slate-800">{machine.name}</h3>
                    <span className="text-[11px] text-slate-400">معرف: #{machine.id}</span>
                  </div>
                </div>

                <span
                  className={`badge ${
                    machine.current_balance > 1000
                      ? 'badge-success'
                      : machine.current_balance > 300
                      ? 'badge-warning'
                      : 'badge-danger'
                  }`}
                >
                  {machine.current_balance > 300 ? 'رصيد كافٍ' : 'منخفض'}
                </span>
              </div>

              {/* Main Balance */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-center">
                <span className="text-xs font-semibold text-slate-500 block">الرصيد الحالي الفعلي</span>
                <span className="text-2xl font-black text-slate-900 tracking-tight block mt-1">
                  {formatCurrency(machine.current_balance)}
                </span>
              </div>

              {/* Stats Breakdown */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 rounded-lg bg-white border border-slate-100">
                  <span className="text-slate-400 block text-[11px]">الرصيد الافتتاحي</span>
                  <strong className="text-slate-700 font-bold block mt-0.5">
                    {formatCurrency(machine.opening_balance)}
                  </strong>
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-slate-100">
                  <span className="text-slate-400 block text-[11px]">إجمالي الشحنات</span>
                  <strong className="text-blue-600 font-bold block mt-0.5">
                    {formatCurrency(machine.total_replenishments || 0)}
                  </strong>
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-slate-100">
                  <span className="text-slate-400 block text-[11px]">المسحوب للعمليات</span>
                  <strong className="text-slate-700 font-bold block mt-0.5">
                    {formatCurrency(machine.total_withdrawn)}
                  </strong>
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-slate-100">
                  <span className="text-slate-400 block text-[11px]">صافي الربح المحقق</span>
                  <strong className="text-emerald-600 font-bold block mt-0.5">
                    {formatCurrency(machine.total_profit)}
                  </strong>
                </div>
              </div>
            </div>

            {/* Actions Footer */}
            <div className="mt-5 pt-3 border-t border-slate-100 flex items-center gap-2">
              <button
                onClick={() => {
                  setActiveMachine(machine);
                  setReplenishModalOpen(true);
                }}
                className="btn-primary !py-2 flex-1 text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>شحن رصيد</span>
              </button>

              <button
                onClick={() => {
                  setActiveMachine(machine);
                  setEditName(machine.name);
                  setEditOpeningBalance(String(machine.opening_balance));
                  setEditModalOpen(true);
                }}
                className="btn-secondary !py-2 text-xs"
                title="تعديل بيانات الماكينة والرصيد الافتتاحي"
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => {
                  setActiveMachine(machine);
                  setHistoryModalOpen(true);
                }}
                className="btn-secondary !py-2 text-xs"
                title="سجل التدقيق والشحن"
              >
                <History className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Create Machine Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="إضافة ماكينة دفع جديدة"
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الماكينة *</label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="مثال: ماكينة فوري 4، أمان..."
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الرصيد الافتتاحي (ج.م)</label>
            <input
              type="number"
              step="any"
              min="0"
              value={newOpeningBalance}
              onChange={(e) => setNewOpeningBalance(e.target.value)}
              placeholder="0.00"
              className="input-field"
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
              {createMutation.isPending ? 'جاري الحفظ...' : 'إضافة الماكينة'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Replenish Modal with Admin Password Protection */}
      <AdminReplenishModal
        isOpen={replenishModalOpen}
        onClose={() => setReplenishModalOpen(false)}
        defaultMachineId={activeMachine?.id}
      />

      {/* Edit Machine Modal */}
      <Modal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={`تعديل بيانات ${activeMachine?.name}`}
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الماكينة</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الرصيد الافتتاحي (ج.م)</label>
            <input
              type="number"
              step="any"
              value={editOpeningBalance}
              onChange={(e) => setEditOpeningBalance(e.target.value)}
              className="input-field"
            />
            <span className="text-[11px] text-amber-600 mt-1 block">
              ملاحظة: تعديل الرصيد الافتتاحي سيعيد احتساب الرصيد الحالي ويسجل في سجل التدقيق
            </span>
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
              disabled={updateMutation.isPending}
              className="btn-primary"
            >
              {updateMutation.isPending ? 'جاري الحفظ...' : 'حفظ التعديلات'}
            </button>
          </div>
        </form>
      </Modal>

      {/* History & Audit Modal */}
      <Modal
        isOpen={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        title={`سجل وحركات ${activeMachine?.name}`}
        maxWidth="xl"
      >
        <div className="space-y-6">
          {/* Replenishments History */}
          <div>
            <h4 className="text-sm font-bold text-slate-800 mb-2 flex items-center gap-1.5">
              <RefreshCw className="w-4 h-4 text-blue-600" />
              <span>سجل شحنات الرصيد</span>
            </h4>
            <div className="max-h-48 overflow-y-auto border border-slate-100 rounded-xl">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-slate-500 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">التاريخ</th>
                    <th className="py-2 px-3">مبلغ الشحن</th>
                    <th className="py-2 px-3">الملاحظات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {machineDetails?.replenishments?.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-4 text-center text-slate-400">
                        لا توجد شحنات مسجلة لهذه الماكينة بعد
                      </td>
                    </tr>
                  ) : (
                    machineDetails?.replenishments?.map((r: MachineReplenishment) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono">{formatDate(r.created_at, true)}</td>
                        <td className="py-2 px-3 font-bold text-emerald-600">
                          +{formatCurrency(r.amount)}
                        </td>
                        <td className="py-2 px-3 text-slate-500">{r.notes || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Audit Logs */}
          <div>
            <h4 className="text-sm font-bold text-slate-800 mb-2 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              <span>سجل التدقيق والتعديلات (Audit Log)</span>
            </h4>
            <div className="max-h-48 overflow-y-auto border border-slate-100 rounded-xl">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-slate-500 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">التاريخ</th>
                    <th className="py-2 px-3">الحقل المعدل</th>
                    <th className="py-2 px-3">القيمة السابقة</th>
                    <th className="py-2 px-3">القيمة الجديدة</th>
                    <th className="py-2 px-3">المعدل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-400">
                        لم يتم إجراء أي تعديلات على بيانات الماكينة
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono">{formatDate(log.changed_at, true)}</td>
                        <td className="py-2 px-3 font-bold text-slate-700">
                          {log.field_changed === 'name' ? 'اسم الماكينة' : 'الرصيد الافتتاحي'}
                        </td>
                        <td className="py-2 px-3 text-rose-600 font-mono">{log.old_value || '-'}</td>
                        <td className="py-2 px-3 text-emerald-600 font-mono">{log.new_value || '-'}</td>
                        <td className="py-2 px-3 text-slate-600">{log.changed_by_name || 'المدير'}</td>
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
