import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from './Modal';
import { api } from '../../lib/api';
import { Machine } from '../../types';
import { formatCurrency } from '../../lib/utils';
import { Zap, Smartphone, ArrowDownLeft, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';

interface AdminReplenishModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMachineId?: number;
}

export const AdminReplenishModal: React.FC<AdminReplenishModalProps> = ({
  isOpen,
  onClose,
  defaultMachineId,
}) => {
  const queryClient = useQueryClient();
  const [machineId, setMachineId] = useState<number | ''>('');
  const [source, setSource] = useState<'cash' | 'external'>('cash');
  const [amount, setAmount] = useState<string>('');
  const [adminPassword, setAdminPassword] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const { data: machines = [] } = useQuery<Machine[]>({
    queryKey: ['machines'],
    queryFn: async () => (await api.get('/machines')).data,
    enabled: isOpen,
  });

  useEffect(() => {
    if (defaultMachineId) {
      setMachineId(defaultMachineId);
    } else if (machines.length > 0 && (machineId === '' || !machines.some(m => m.id === machineId))) {
      setMachineId(machines[0].id);
    }
  }, [defaultMachineId, machines, machineId]);

  const selectedMachine = machines.find((m) => m.id === Number(machineId));
  const numAmount = parseFloat(amount) || 0;
  const currentBal = selectedMachine?.current_balance || 0;
  const projectedBal = currentBal + numAmount;

  const replenishMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post(`/machines/${machineId}/replenish`, {
          amount: numAmount,
          source: source,
          notes: notes.trim() || undefined,
          admin_password: adminPassword,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['machines'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success(`تم شحن رصيد ${selectedMachine?.name || 'الماكينة'} بنجاح (+${formatCurrency(numAmount)})`);
      handleClose();
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'فشل شحن الماكينة');
    },
  });

  const handleClose = () => {
    setAmount('');
    setNotes('');
    setAdminPassword('');
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!machineId) {
      toast.error('يرجى اختيار الماكينة');
      return;
    }
    if (numAmount <= 0) {
      toast.error('يرجى إدخال مبلغ شحن صحيح');
      return;
    }
    if (!adminPassword) {
      toast.error('يرجى إدخال كلمة مرور المدير لتأكيد العملية');
      return;
    }
    replenishMutation.mutate();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="⚡ شحن رصيد ماكينة (إدارة النظام)"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Machine selection pills */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-2">اختر الماكينة المراد شحنها *</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {machines.map((m) => {
              const isSelected = m.id === Number(machineId);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMachineId(m.id)}
                  className={`p-3 rounded-xl border text-right transition-all flex flex-col justify-between gap-1.5 ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20 text-blue-900 shadow-xs'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs">{m.name}</span>
                    <Smartphone className={`w-4 h-4 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`} />
                  </div>
                  <span className="text-[11px] font-mono font-black text-slate-600">
                    الرصيد: {formatCurrency(m.current_balance)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Balance Preview Card */}
        {selectedMachine && (
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-4 rounded-xl border border-blue-100 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-500 block">الرصيد الحالي</span>
              <span className="text-base font-black text-slate-800 font-mono">
                {formatCurrency(currentBal)}
              </span>
            </div>
            <div className="text-blue-500 font-bold text-lg">➔</div>
            <div>
              <span className="text-[11px] font-bold text-slate-500 block">الرصيد بعد الشحن</span>
              <span className={`text-base font-black font-mono ${numAmount > 0 ? 'text-emerald-700 font-black' : 'text-slate-700'}`}>
                {formatCurrency(projectedBal)}
              </span>
            </div>
          </div>
        )}

        {/* Amount Input */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            مبلغ الشحن (ج.م) *
          </label>
          <div className="relative">
            <input
              type="number"
              step="any"
              min="1"
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="مثال: 5000"
              className="input-field text-xl font-bold font-mono text-blue-700 pr-3 pl-14 py-2.5"
            />
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 text-xs font-bold">
              ج.م
            </div>
          </div>
        </div>

        {/* Source Selector */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">مصدر أموال الشحن</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSource('cash')}
              className={`p-2.5 rounded-xl border text-right transition-all text-xs ${
                source === 'cash'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-900 font-bold ring-1 ring-emerald-500'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <div className="font-bold">من درج الخزينة كاش</div>
              <div className="text-[10px] text-slate-500 mt-0.5">يخصم المبلغ من الخزينة تلقائياً</div>
            </button>
            <button
              type="button"
              onClick={() => setSource('external')}
              className={`p-2.5 rounded-xl border text-right transition-all text-xs ${
                source === 'external'
                  ? 'border-blue-600 bg-blue-50 text-blue-900 font-bold ring-1 ring-blue-500'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <div className="font-bold">مصدر خارجي / تحويل</div>
              <div className="text-[10px] text-slate-500 mt-0.5">لا يخصم من الخزينة النقدية</div>
            </button>
          </div>
        </div>

        {/* Quick Amount Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-400 ml-1">مبالغ سريعة:</span>
          {[500, 1000, 2000, 3000, 5000, 10000].map((val) => (
            <button
              key={val}
              type="button"
              onClick={() => setAmount(String(val))}
              className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-mono font-bold transition-colors"
            >
              +{val.toLocaleString('ar-EG')}
            </button>
          ))}
        </div>

        {/* Notes */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            ملاحظات الشحن (اختياري)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="مثال: تحويل بنكي، شحن نقدي كاش، مورد..."
            className="input-field text-xs"
          />
        </div>

        {/* Admin Password Field */}
        <div className="bg-amber-50/80 p-3 rounded-xl border border-amber-200">
          <label className="block text-xs font-bold text-amber-900 mb-1 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-amber-600" />
            <span>كلمة مرور المدير لتأكيد العملية * (خاص بالإدارة)</span>
          </label>
          <input
            type="password"
            required
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            placeholder="أدخل كلمة مرور الإدارة لتأكيد الشحن..."
            className="input-field text-xs bg-white font-mono"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={handleClose}
            className="btn-secondary !text-xs !py-2"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={replenishMutation.isPending || numAmount <= 0}
            className="btn-primary !text-xs sm:!text-sm font-bold flex items-center gap-1.5 shadow-sm shadow-blue-500/20"
          >
            <Zap className="w-4 h-4" />
            <span>{replenishMutation.isPending ? 'جاري الشحن...' : `تأكيد شحن الماكينة (${formatCurrency(numAmount)})`}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
