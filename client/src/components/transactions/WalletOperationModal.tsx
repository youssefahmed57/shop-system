import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '../common/Modal';
import { api } from '../../lib/api';
import { Wallet, WalletOpType, Machine } from '../../types';
import { formatCurrency } from '../../lib/utils';
import toast from 'react-hot-toast';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Landmark,
  Smartphone,
  Zap,
  PhoneCall,
  User,
  ShieldCheck,
  CheckCircle2,
  MonitorSmartphone,
} from 'lucide-react';

interface WalletOperationModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultOpType?: WalletOpType;
}

export const WalletOperationModal: React.FC<WalletOperationModalProps> = ({
  isOpen,
  onClose,
  defaultOpType = 'cash_out',
}) => {
  const queryClient = useQueryClient();
  const [opType, setOpType] = useState<WalletOpType>(defaultOpType);

  // Form states
  const [fromWalletId, setFromWalletId] = useState<number | ''>('');
  const [toWalletId, setToWalletId] = useState<number | ''>('');
  const [amount, setAmount] = useState<string>('');
  const [fee, setFee] = useState<string>('0');
  const [clientName, setClientName] = useState<string>('');
  const [clientPhone, setClientPhone] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [transferDirection, setTransferDirection] = useState<'to_drawer' | 'from_drawer'>('to_drawer');
  const [singleWalletId, setSingleWalletId] = useState<number | ''>('');
  const [machineId, setMachineId] = useState<number | ''>('');

  const { data: wallets = [] } = useQuery<Wallet[]>({
    queryKey: ['wallets'],
    queryFn: async () => (await api.get('/wallets')).data,
    enabled: isOpen,
  });

  const { data: machines = [] } = useQuery<any[]>({
    queryKey: ['machines'],
    queryFn: async () => (await api.get('/machines')).data,
    enabled: isOpen,
  });

  const numAmount = parseFloat(amount) || 0;
  const numFee = parseFloat(fee) || 0;

  // Derived figures
  let cashHandover = 0; // For cash_out (سلم الزبون كاش)
  let cashTake = 0; // For cash_in (استلم من الزبون كاش)
  let exchangeSent = 0; // For wallet_to_wallet (حول للزبون)

  if (opType === 'cash_out') {
    cashHandover = Math.max(0, numAmount - numFee);
  } else if (opType === 'cash_in') {
    cashTake = numAmount + numFee;
  } else if (opType === 'wallet_to_wallet') {
    exchangeSent = Math.max(0, numAmount - numFee);
  }

  const machineCashOut = opType === 'machine_cash_out' ? Math.max(0, numAmount - numFee) : 0;

  const opMutation = useMutation({
    mutationFn: async () => {
      const payload: any = {
        op_type: opType,
        amount: numAmount,
        fee: opType === 'drawer_transfer' ? 0 : numFee,
        client_name: clientName.trim() || undefined,
        client_phone: clientPhone.trim() || undefined,
        notes: notes.trim() || undefined,
      };

      if (opType === 'cash_out') {
        payload.to_wallet_id = Number(toWalletId);
      } else if (opType === 'cash_in') {
        payload.from_wallet_id = Number(fromWalletId);
      } else if (opType === 'wallet_to_wallet') {
        payload.to_wallet_id = Number(toWalletId);
        payload.from_wallet_id = Number(fromWalletId);
      } else if (opType === 'drawer_transfer') {
        payload.direction = transferDirection;
        payload.wallet_id = Number(singleWalletId);
      } else if (opType === 'machine_cash_out') {
        payload.machine_id = Number(machineId);
      }

      return (await api.post('/wallets/operations', payload)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['wallet-operations'] });
      toast.success('تم تنفيذ وقيد حركة المحفظة والدرج بنجاح!');
      handleReset();
      onClose();
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'حدث خطأ أثناء تنفيذ العملية');
    },
  });

  const handleReset = () => {
    setAmount('');
    setFee('0');
    setClientName('');
    setClientPhone('');
    setNotes('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (numAmount <= 0) {
      toast.error('يرجى إدخال مبلغ صحيح');
      return;
    }
    if (opType === 'cash_out' && !toWalletId) {
      toast.error('يرجى اختيار المحفظة المستلم عليها');
      return;
    }
    if (opType === 'cash_in' && !fromWalletId) {
      toast.error('يرجى اختيار المحفظة المحول منها');
      return;
    }
    if (opType === 'wallet_to_wallet') {
      if (!toWalletId || !fromWalletId) {
        toast.error('يرجى تحديد المحفظتين للتبديل');
        return;
      }
      if (Number(toWalletId) === Number(fromWalletId)) {
        toast.error('لا يمكن التبديل بين نفس المحفظة');
        return;
      }
    }
    if (opType === 'drawer_transfer' && !singleWalletId) {
      toast.error('يرجى اختيار المحفظة للتحويل');
      return;
    }
    if (opType === 'machine_cash_out' && !machineId) {
      toast.error('يرجى اختيار الماكينة المستلم عليها');
      return;
    }

    opMutation.mutate();
  };

  const toWallet = wallets.find((w) => w.id === Number(toWalletId));
  const fromWallet = wallets.find((w) => w.id === Number(fromWalletId));
  const singleWallet = wallets.find((w) => w.id === Number(singleWalletId));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="عمليات المحافظ والتحويلات النقدية" maxWidth="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Operation Type Switcher */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">نوع العملية المطلوبة</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setOpType('cash_out')}
              className={`p-2.5 rounded-xl border text-right transition-all flex flex-col justify-between ${
                opType === 'cash_out'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-500/20 font-bold'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs">سحب كاش للزبون</span>
                <ArrowDownLeft className={`w-4 h-4 ${opType === 'cash_out' ? 'text-emerald-600' : 'text-slate-400'}`} />
              </div>
              <span className="text-[10px] text-slate-500">حول للمحفظة ويستلم كاش</span>
            </button>

            <button
              type="button"
              onClick={() => setOpType('cash_in')}
              className={`p-2.5 rounded-xl border text-right transition-all flex flex-col justify-between ${
                opType === 'cash_in'
                  ? 'border-blue-600 bg-blue-50 text-blue-950 ring-2 ring-blue-500/20 font-bold'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs">تحويل كاش لمحفظة</span>
                <ArrowUpRight className={`w-4 h-4 ${opType === 'cash_in' ? 'text-blue-600' : 'text-slate-400'}`} />
              </div>
              <span className="text-[10px] text-slate-500">دفع كاش ونحول له من المحفظة</span>
            </button>

            <button
              type="button"
              onClick={() => setOpType('wallet_to_wallet')}
              className={`p-2.5 rounded-xl border text-right transition-all flex flex-col justify-between ${
                opType === 'wallet_to_wallet'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-500/20 font-bold'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs">تبديل بين المحافظ</span>
                <ArrowLeftRight className={`w-4 h-4 ${opType === 'wallet_to_wallet' ? 'text-indigo-600' : 'text-slate-400'}`} />
              </div>
              <span className="text-[10px] text-slate-500">دفع فودافون واستلم إنستا</span>
            </button>

            <button
              type="button"
              onClick={() => setOpType('drawer_transfer')}
              className={`p-2.5 rounded-xl border text-right transition-all flex flex-col justify-between ${
                opType === 'drawer_transfer'
                  ? 'border-amber-600 bg-amber-50 text-amber-950 ring-2 ring-amber-500/20 font-bold'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs">تحويل وتغذية داخلية</span>
                <Landmark className={`w-4 h-4 ${opType === 'drawer_transfer' ? 'text-amber-600' : 'text-slate-400'}`} />
              </div>
              <span className="text-[10px] text-slate-500">نقل بين الدرج والمحافظ</span>
            </button>

            <button
              type="button"
              onClick={() => setOpType('machine_cash_out')}
              className={`p-2.5 rounded-xl border text-right transition-all flex flex-col justify-between ${
                opType === 'machine_cash_out'
                  ? 'border-purple-600 bg-purple-50 text-purple-950 ring-2 ring-purple-500/20 font-bold'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs">تحويل على الماكينة</span>
                <MonitorSmartphone className={`w-4 h-4 ${opType === 'machine_cash_out' ? 'text-purple-600' : 'text-slate-400'}`} />
              </div>
              <span className="text-[10px] text-slate-500">حول للماكينة واستلم كاش</span>
            </button>
          </div>
        </div>

        {/* Dynamic Fields by Operation Type */}

        {/* 1. Cash Out (الزبون حول للمحفظة ويستلم كاش من الدرج) */}
        {opType === 'cash_out' && (
          <div className="space-y-3 p-3.5 bg-emerald-50/50 border border-emerald-200 rounded-2xl">
            <div>
              <label className="block text-xs font-bold text-emerald-950 mb-1">
                المحفظة المستلم عليها المبلغ (فودافون كاش / إنستاباي) *
              </label>
              <select
                value={toWalletId}
                onChange={(e) => setToWalletId(Number(e.target.value))}
                className="input-field text-xs bg-white"
                required
              >
                <option value="">-- اختر خط الاستلام --</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.type === 'vodafone_cash' ? '📱 فودافون كاش: ' : '⚡ إنستاباي: '} {w.name} ({w.phone_or_handle}) - رصيد: {w.balance} ج.م
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ المحول للمحفظة (ج.م) *</label>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="مثال: 1000"
                  className="input-field text-base font-bold font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">عمولة المحل (ج.م) *</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                  placeholder="مثال: 20"
                  className="input-field text-base font-bold font-mono text-emerald-700"
                />
              </div>
            </div>

            {/* Quick buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-500 font-bold">مبلغ:</span>
                {[100, 200, 500, 1000, 2000, 3000].map((amt) => (
                  <button
                    type="button"
                    key={amt}
                    onClick={() => setAmount(String(amt))}
                    className="px-2 py-0.5 bg-white border border-slate-200 hover:bg-emerald-600 hover:text-white rounded text-[11px] font-mono font-bold"
                  >
                    {amt}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-500 font-bold">عمولة:</span>
                {[5, 10, 15, 20, 30, 50].map((f) => (
                  <button
                    type="button"
                    key={f}
                    onClick={() => setFee(String(f))}
                    className="px-2 py-0.5 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-600 hover:text-white rounded text-[11px] font-mono font-bold"
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {/* Calculated Breakdown Card */}
            <div className="p-3 bg-white border border-emerald-200 rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between items-center text-slate-700">
                <span>المبلغ المسلم للزبون كاش من الدرج:</span>
                <strong className="text-base font-black text-rose-700 font-mono">
                  {formatCurrency(cashHandover)}
                </strong>
              </div>
              <div className="flex justify-between items-center text-slate-700">
                <span>صافي ربح المحل من العملية:</span>
                <strong className="text-sm font-black text-emerald-700 font-mono">
                  +{formatCurrency(numFee)}
                </strong>
              </div>
              <div className="text-[11px] text-emerald-800 pt-1 border-t border-emerald-100 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  سيزيد رصيد المحفظة (+{formatCurrency(numAmount)}) وسيخرج من الدرج (-{formatCurrency(cashHandover)}).
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 2. Cash In (الزبون دفع كاش ونحول له من المحفظة) */}
        {opType === 'cash_in' && (
          <div className="space-y-3 p-3.5 bg-blue-50/50 border border-blue-200 rounded-2xl">
            <div>
              <label className="block text-xs font-bold text-blue-950 mb-1">
                المحفظة المحول منها للزبون *
              </label>
              <select
                value={fromWalletId}
                onChange={(e) => setFromWalletId(Number(e.target.value))}
                className="input-field text-xs bg-white"
                required
              >
                <option value="">-- اختر خط التحويل --</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.type === 'vodafone_cash' ? '📱 فودافون كاش: ' : '⚡ إنستاباي: '} {w.name} ({w.phone_or_handle}) - رصيد: {w.balance} ج.م
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ المحول للزبون (ج.م) *</label>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="مثال: 1000"
                  className="input-field text-base font-bold font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">عمولة المحل (ج.م) *</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                  placeholder="مثال: 15"
                  className="input-field text-base font-bold font-mono text-emerald-700"
                />
              </div>
            </div>

            {/* Quick buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-500 font-bold">مبلغ:</span>
                {[100, 200, 500, 1000, 2000, 3000].map((amt) => (
                  <button
                    type="button"
                    key={amt}
                    onClick={() => setAmount(String(amt))}
                    className="px-2 py-0.5 bg-white border border-slate-200 hover:bg-blue-600 hover:text-white rounded text-[11px] font-mono font-bold"
                  >
                    {amt}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-500 font-bold">عمولة:</span>
                {[5, 10, 15, 20, 30, 50].map((f) => (
                  <button
                    type="button"
                    key={f}
                    onClick={() => setFee(String(f))}
                    className="px-2 py-0.5 bg-white border border-blue-300 text-blue-800 hover:bg-blue-600 hover:text-white rounded text-[11px] font-mono font-bold"
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {/* Calculated Breakdown Card */}
            <div className="p-3 bg-white border border-blue-200 rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between items-center text-slate-700">
                <span>المبلغ المطلوب استلامه في الدرج كاش:</span>
                <strong className="text-base font-black text-emerald-700 font-mono">
                  {formatCurrency(cashTake)}
                </strong>
              </div>
              <div className="flex justify-between items-center text-slate-700">
                <span>صافي ربح المحل من العملية:</span>
                <strong className="text-sm font-black text-emerald-700 font-mono">
                  +{formatCurrency(numFee)}
                </strong>
              </div>
              <div className="text-[11px] text-blue-800 pt-1 border-t border-blue-100 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  سينقص رصيد المحفظة (-{formatCurrency(numAmount)}) وسيدخل الدرج كاش (+{formatCurrency(cashTake)}).
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 3. Wallet to Wallet Exchange */}
        {opType === 'wallet_to_wallet' && (
          <div className="space-y-3 p-3.5 bg-indigo-50/50 border border-indigo-200 rounded-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-indigo-950 mb-1">
                  المحفظة المستلم عليها (الزبون حول عليها) *
                </label>
                <select
                  value={toWalletId}
                  onChange={(e) => setToWalletId(Number(e.target.value))}
                  className="input-field text-xs bg-white"
                  required
                >
                  <option value="">-- اختر خط الاستلام --</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.type === 'vodafone_cash' ? '📱 فودافون كاش: ' : '⚡ إنستاباي: '} {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-indigo-950 mb-1">
                  المحفظة المحول منها (المحل حول منها للزبون) *
                </label>
                <select
                  value={fromWalletId}
                  onChange={(e) => setFromWalletId(Number(e.target.value))}
                  className="input-field text-xs bg-white"
                  required
                >
                  <option value="">-- اختر خط التحويل --</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.type === 'vodafone_cash' ? '📱 فودافون كاش: ' : '⚡ إنستاباي: '} {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ المستلم من الزبون (ج.م) *</label>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="مثال: 1000"
                  className="input-field text-base font-bold font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">عمولة التبديل (ج.م) *</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                  placeholder="مثال: 20"
                  className="input-field text-base font-bold font-mono text-emerald-700"
                />
              </div>
            </div>

            {/* Calculated Breakdown Card */}
            <div className="p-3 bg-white border border-indigo-200 rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between items-center text-slate-700">
                <span>المبلغ المحول للزبون على حسابه الآخر:</span>
                <strong className="text-base font-black text-indigo-700 font-mono">
                  {formatCurrency(exchangeSent)}
                </strong>
              </div>
              <div className="flex justify-between items-center text-slate-700">
                <span>صافي ربح المحل:</span>
                <strong className="text-sm font-black text-emerald-700 font-mono">
                  +{formatCurrency(numFee)}
                </strong>
              </div>
            </div>
          </div>
        )}

        {/* 4. Drawer Transfer (تغذية أو تسوية داخلية بدون عمولة) */}
        {opType === 'drawer_transfer' && (
          <div className="space-y-3 p-3.5 bg-amber-50/50 border border-amber-200 rounded-2xl">
            <div>
              <label className="block text-xs font-bold text-amber-950 mb-1">اتجاه التحويل الداخلي *</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTransferDirection('to_drawer')}
                  className={`p-2.5 rounded-xl border text-xs font-bold text-center transition-all ${
                    transferDirection === 'to_drawer'
                      ? 'border-emerald-600 bg-white ring-2 ring-emerald-500/20 text-emerald-900'
                      : 'border-amber-200 bg-white/70 text-slate-700 hover:bg-white'
                  }`}
                >
                  سحب من المحفظة وإيداع بالدرج (كاش أوت للمحل)
                </button>

                <button
                  type="button"
                  onClick={() => setTransferDirection('from_drawer')}
                  className={`p-2.5 rounded-xl border text-xs font-bold text-center transition-all ${
                    transferDirection === 'from_drawer'
                      ? 'border-blue-600 bg-white ring-2 ring-blue-500/20 text-blue-900'
                      : 'border-amber-200 bg-white/70 text-slate-700 hover:bg-white'
                  }`}
                >
                  أخذ كاش من الدرج وتغذية المحفظة
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">المحفظة المستهدفة *</label>
              <select
                value={singleWalletId}
                onChange={(e) => setSingleWalletId(Number(e.target.value))}
                className="input-field text-xs bg-white"
                required
              >
                <option value="">-- اختر المحفظة --</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.phone_or_handle}) - رصيد: {w.balance} ج.م
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ المحول داخلياً (ج.م) *</label>
              <input
                type="number"
                step="any"
                min="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="مثال: 5000"
                className="input-field text-base font-bold font-mono"
              />
            </div>
          </div>
        )}

        {/* 5. Machine Cash Out (الزبون حول على الماكينة واستلم كاش من الدرج) */}
        {opType === 'machine_cash_out' && (
          <div className="space-y-3 p-3.5 bg-purple-50/50 border border-purple-200 rounded-2xl">
            <div>
              <label className="block text-xs font-bold text-purple-950 mb-1">
                الماكينة المستلم عليها (الزبون حول عليها) *
              </label>
              <select
                value={machineId}
                onChange={(e) => setMachineId(Number(e.target.value))}
                className="input-field text-xs bg-white"
                required
              >
                <option value="">-- اختر الماكينة --</option>
                {machines.map((m: any) => (
                  <option key={m.id} value={m.id}>
                    🖥️ {m.name} — رصيد: {m.current_balance} ج.م
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ المحول على الماكينة (ج.م) *</label>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="مثال: 1000"
                  className="input-field text-base font-bold font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">عمولة المحل (ج.م) *</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                  placeholder="مثال: 20"
                  className="input-field text-base font-bold font-mono text-purple-700"
                />
              </div>
            </div>

            {/* Quick buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-500 font-bold">مبلغ:</span>
                {[100, 200, 500, 1000, 2000, 3000].map((amt) => (
                  <button
                    type="button"
                    key={amt}
                    onClick={() => setAmount(String(amt))}
                    className="px-2 py-0.5 bg-white border border-slate-200 hover:bg-purple-600 hover:text-white rounded text-[11px] font-mono font-bold"
                  >
                    {amt}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-slate-500 font-bold">عمولة:</span>
                {[5, 10, 15, 20, 30, 50].map((f) => (
                  <button
                    type="button"
                    key={f}
                    onClick={() => setFee(String(f))}
                    className="px-2 py-0.5 bg-white border border-purple-300 text-purple-800 hover:bg-purple-600 hover:text-white rounded text-[11px] font-mono font-bold"
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {/* Calculated Breakdown Card */}
            <div className="p-3 bg-white border border-purple-200 rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between items-center text-slate-700">
                <span>الكاش المسلم للزبون من الدرج:</span>
                <strong className="text-base font-black text-rose-700 font-mono">
                  {formatCurrency(machineCashOut)}
                </strong>
              </div>
              <div className="flex justify-between items-center text-slate-700">
                <span>صافي ربح المحل من العملية:</span>
                <strong className="text-sm font-black text-emerald-700 font-mono">
                  +{formatCurrency(numFee)}
                </strong>
              </div>
              <div className="flex justify-between items-center text-slate-700">
                <span>رصيد الماكينة سيزيد بـ:</span>
                <strong className="text-sm font-black text-purple-700 font-mono">
                  +{formatCurrency(numAmount)}
                </strong>
              </div>
              <div className="text-[11px] text-purple-800 pt-1 border-t border-purple-100 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  الماكينة ستستلم (+{formatCurrency(numAmount)}) والدرج سيخرج منه (-{formatCurrency(machineCashOut)}) للزبون كاش.
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Client details (For customer operations) */}
        {opType !== 'drawer_transfer' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">اسم العميل (اختياري)</label>
              <div className="relative">
                <User className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5" />
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="مثال: محمد إبراهيم"
                  className="input-field pr-8 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">رقم هاتف العميل (اختياري)</label>
              <div className="relative">
                <PhoneCall className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5" />
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="010XXXXXXXX"
                  className="input-field pr-8 text-xs font-mono"
                />
              </div>
            </div>
          </div>
        )}

        {/* Notes */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات (اختياري)</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="مثال: كود التحويل، اسم المستلم..."
            className="input-field text-xs"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
            disabled={opMutation.isPending}
          >
            إلغاء
          </button>
          <button
            type="submit"
            className="btn-primary min-w-[130px]"
            disabled={opMutation.isPending}
          >
            {opMutation.isPending ? 'جاري التنفيذ...' : 'تأكيد وقيد العملية'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
