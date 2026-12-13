import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '../common/Modal';
import { api } from '../../lib/api';
import { Machine, ServiceType, PaymentMethod, Wallet } from '../../types';
import { SERVICE_MAP, PAYMENT_METHODS_MAP, formatCurrency } from '../../lib/utils';
import toast from 'react-hot-toast';
import { Smartphone, Zap, ArrowDownLeft, ShieldCheck, Clock, User, PhoneCall, Plus } from 'lucide-react';

interface QuickTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMachineId?: number;
}

export const QuickTransactionModal: React.FC<QuickTransactionModalProps> = ({
  isOpen,
  onClose,
  defaultMachineId,
}) => {
  const queryClient = useQueryClient();
  const [machineId, setMachineId] = useState<number | ''>('');
  const [serviceType, setServiceType] = useState<ServiceType>('vodafone_cash');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [customerAmount, setCustomerAmount] = useState<string>('');
  const [machineAmount, setMachineAmount] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // New features: Deferred & No Commission & Wallets
  const [isDeferred, setIsDeferred] = useState<boolean>(false);
  const [noCommission, setNoCommission] = useState<boolean>(false);
  const [debtorName, setDebtorName] = useState<string>('');
  const [selectedWalletId, setSelectedWalletId] = useState<number | ''>('');
  const [showAddWalletModal, setShowAddWalletModal] = useState<boolean>(false);
  const [newWalletName, setNewWalletName] = useState<string>('');
  const [newWalletPhone, setNewWalletPhone] = useState<string>('');

  const { data: machines = [] } = useQuery<Machine[]>({
    queryKey: ['machines'],
    queryFn: async () => (await api.get('/machines')).data,
    enabled: isOpen,
  });

  const { data: wallets = [] } = useQuery<Wallet[]>({
    queryKey: ['wallets'],
    queryFn: async () => (await api.get('/wallets')).data,
    enabled: isOpen,
  });

  useEffect(() => {
    if (defaultMachineId) {
      setMachineId(defaultMachineId);
    } else if (machines.length > 0 && machineId === '') {
      setMachineId(machines[0].id);
    }
  }, [defaultMachineId, machines, machineId]);

  // Set default wallet if payment method matches
  useEffect(() => {
    if (paymentMethod === 'vodafone_cash' || paymentMethod === 'instapay') {
      const matching = wallets.filter((w) => w.type === paymentMethod);
      if (matching.length > 0 && (!selectedWalletId || !matching.some((m) => m.id === selectedWalletId))) {
        setSelectedWalletId(matching[0].id);
      }
    } else {
      setSelectedWalletId('');
    }
  }, [paymentMethod, wallets]);

  const numCustomerAmount = parseFloat(customerAmount) || 0;
  const numMachineAmount = parseFloat(machineAmount) || 0;
  const profit = numCustomerAmount - numMachineAmount;

  // Sync amounts if no commission is checked
  const handleMachineAmountChange = (val: string) => {
    setMachineAmount(val);
    if (noCommission) {
      setCustomerAmount(val);
    }
  };

  const handleCustomerAmountChange = (val: string) => {
    setCustomerAmount(val);
    if (!machineAmount && !noCommission) {
      setMachineAmount(val);
    }
  };

  const handleNoCommissionToggle = (checked: boolean) => {
    setNoCommission(checked);
    if (checked && machineAmount) {
      setCustomerAmount(machineAmount);
    }
  };

  const createWalletMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/wallets', {
          type: paymentMethod === 'instapay' ? 'instapay' : 'vodafone_cash',
          name: newWalletName.trim(),
          phone_or_handle: newWalletPhone.trim(),
          balance: 0,
        })
      ).data;
    },
    onSuccess: (newW: Wallet) => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      setSelectedWalletId(newW.id);
      setShowAddWalletModal(false);
      setNewWalletName('');
      setNewWalletPhone('');
      toast.success('تمت إضافة الحساب / الخط بنجاح');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'فشل إضافة الحساب');
    },
  });

  const createTxMutation = useMutation({
    mutationFn: async () => {
      const payload: any = {
        machine_id: Number(machineId),
        service_type: serviceType,
        customer_amount: numCustomerAmount,
        machine_amount: numMachineAmount,
        payment_method: isDeferred ? 'cash' : paymentMethod,
        notes: notes.trim() || undefined,
        is_collected: isDeferred ? 0 : 1,
        debtor_name: isDeferred ? debtorName.trim() : undefined,
        wallet_id:
          !isDeferred && (paymentMethod === 'vodafone_cash' || paymentMethod === 'instapay') && selectedWalletId
            ? Number(selectedWalletId)
            : undefined,
      };
      return (await api.post('/transactions', payload)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['machines'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success(
        isDeferred
          ? 'تم تسجيل الشحن الآجل وخصم رصيد الماكينة! (في انتظار التحصيل)'
          : 'تم تسجيل المعاملة وخصم الرصيد بنجاح!'
      );
      handleReset();
      onClose();
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'حدث خطأ أثناء حفظ المعاملة');
    },
  });

  const handleReset = () => {
    setCustomerAmount('');
    setMachineAmount('');
    setNotes('');
    setIsDeferred(false);
    setNoCommission(false);
    setDebtorName('');
    setSelectedWalletId('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!machineId) {
      toast.error('يرجى اختيار الماكينة');
      return;
    }
    if (isDeferred && !debtorName.trim()) {
      toast.error('يرجى كتابة اسم العميل / الزبون للشحن الآجل');
      return;
    }
    if (numCustomerAmount <= 0) {
      toast.error('يرجى إدخال المبلغ');
      return;
    }
    if (numMachineAmount < 0) {
      toast.error('يرجى إدخال مبلغ صحيح للماكينة');
      return;
    }

    createTxMutation.mutate();
  };

  const selectedMachine = machines.find((m) => m.id === Number(machineId));
  const relevantWallets = wallets.filter(
    (w) => w.type === (paymentMethod === 'instapay' ? 'instapay' : 'vodafone_cash')
  );

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title="تسجيل معاملة / شحن جديد" maxWidth="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Deferred / Not Collected Banner Toggle */}
          <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isDeferred}
                  onChange={(e) => setIsDeferred(e.target.checked)}
                  className="w-4 h-4 text-amber-600 rounded border-amber-300 focus:ring-amber-500"
                />
                <span className="font-bold text-xs text-amber-900 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  شحن آجل (لسه هيدفع / شكك على النوتة)
                </span>
              </label>
              {isDeferred && (
                <span className="text-[10px] bg-amber-200 text-amber-800 font-bold px-2 py-0.5 rounded-full">
                  لن يضاف للخزينة إلا عند التحصيل
                </span>
              )}
            </div>

            {isDeferred && (
              <div className="pt-2 border-t border-amber-200/60 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-amber-900 mb-1">
                    اسم الزبون / العميل المستدين *
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-amber-600 absolute right-2.5 top-2.5" />
                    <input
                      type="text"
                      required={isDeferred}
                      value={debtorName}
                      onChange={(e) => setDebtorName(e.target.value)}
                      placeholder="مثال: أحمد عبد الله (جار المحل)"
                      className="input-field pr-8 text-xs bg-white border-amber-300"
                    />
                  </div>
                </div>

                <div className="flex items-center pt-5">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={noCommission}
                      onChange={(e) => handleNoCommissionToggle(e.target.checked)}
                      className="w-4 h-4 text-amber-600 rounded border-amber-300 focus:ring-amber-500"
                    />
                    <span className="text-xs font-semibold text-amber-900">
                      بدون عمولة (بسعر الماكينة فقط / صافي)
                    </span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Machine selection & current balance badge */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">الماكينة المستخدمة</label>
            <div className="grid grid-cols-3 gap-2">
              {machines.map((m) => {
                const isSelected = machineId === m.id;
                return (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => setMachineId(m.id)}
                    className={`p-2.5 rounded-xl border text-right transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-800">{m.name}</span>
                      <Smartphone className={`w-3.5 h-3.5 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`} />
                    </div>
                    <span className="text-[11px] text-slate-500 mt-1">
                      الرصيد: <strong className="text-slate-700">{m.current_balance}</strong>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Service Type Picker */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">نوع الخدمة</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(SERVICE_MAP) as ServiceType[]).map((key) => {
                const info = SERVICE_MAP[key];
                const isSelected = serviceType === key;
                return (
                  <button
                    type="button"
                    key={key}
                    onClick={() => setServiceType(key)}
                    className={`p-2 rounded-lg text-xs font-medium border text-center transition-all ${
                      isSelected
                        ? 'border-blue-600 bg-blue-600 text-white shadow-xs font-bold'
                        : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {info.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payment Method / Channel Selector (Only if not deferred) */}
          {!isDeferred && (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                طريقة استلام المبلغ من العميل
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {(Object.keys(PAYMENT_METHODS_MAP) as PaymentMethod[]).map((key) => {
                  const pInfo = PAYMENT_METHODS_MAP[key];
                  const isSelected = paymentMethod === key;
                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() => setPaymentMethod(key)}
                      className={`p-2 rounded-lg text-xs font-medium border text-center transition-all ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-bold ring-1 ring-emerald-500'
                          : 'border-slate-200 bg-slate-50/50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {pInfo.label}
                    </button>
                  );
                })}
              </div>

              {/* Sub-selector for Vodafone Cash line or InstaPay account */}
              {(paymentMethod === 'vodafone_cash' || paymentMethod === 'instapay') && (
                <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                      <PhoneCall className="w-3.5 h-3.5 text-blue-600" />
                      {paymentMethod === 'vodafone_cash' ? 'اختر خط فودافون كاش المستلم عليه:' : 'اختر حساب إنستاباي المستلم عليه:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddWalletModal(true)}
                      className="text-[11px] text-blue-700 hover:text-blue-900 font-bold flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      إضافة خط/حساب
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {relevantWallets.map((w) => {
                      const isWalletSel = selectedWalletId === w.id;
                      return (
                        <button
                          type="button"
                          key={w.id}
                          onClick={() => setSelectedWalletId(w.id)}
                          className={`p-2 rounded-lg border text-right transition-all flex items-center justify-between text-xs ${
                            isWalletSel
                              ? 'border-blue-600 bg-white ring-2 ring-blue-500/20 font-bold text-blue-950'
                              : 'border-blue-200/80 bg-white/70 text-slate-700 hover:bg-white'
                          }`}
                        >
                          <div>
                            <div>{w.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono">{w.phone_or_handle}</div>
                          </div>
                          <span className="text-[11px] font-bold text-emerald-700">
                            {formatCurrency(w.balance)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <span className="text-[11px] text-slate-400 mt-1 block">
                {paymentMethod === 'cash'
                  ? '✓ سيتم إضافة المبلغ تلقائياً لدرج الخزينة النقدي الفعلي.'
                  : '⚡ سيتم إضافة المبلغ لرصيد المحفظة / الحساب المختار مباشرة.'}
              </span>
            </div>
          )}

          {/* Quick Preset Amount Buttons */}
          <div>
            <div className="flex flex-wrap items-center gap-1.5 pb-1">
              <span className="text-[11px] font-bold text-slate-500 ml-1">مبالغ سريعة بنقرة واحدة:</span>
              {[10, 20, 25, 50, 100, 150, 200, 500, 1000].map((quickAmt) => (
                <button
                  type="button"
                  key={quickAmt}
                  onClick={() => {
                    setCustomerAmount(String(quickAmt));
                    setMachineAmount(String(quickAmt));
                  }}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-xs font-bold font-mono border border-slate-200 transition-colors"
                >
                  {quickAmt}
                </button>
              ))}
            </div>
          </div>

          {/* Amounts: Customer Amount & Machine Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {isDeferred ? 'المبلغ المطلوب من العميل (ج.م) *' : 'المبلغ المستلم من العميل (ج.م) *'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                disabled={noCommission}
                value={customerAmount}
                onChange={(e) => handleCustomerAmountChange(e.target.value)}
                placeholder="0.00"
                className={`input-field text-base font-bold ${noCommission ? 'bg-slate-100 text-slate-500' : 'text-slate-800'}`}
              />
              <span className="text-[11px] text-slate-400 mt-0.5 block">
                {noCommission ? 'مطابق لمبلغ الماكينة (بدون عمولة)' : isDeferred ? 'المبلغ الذي سيدفعه العميل لاحقاً' : 'المبلغ المستلم في يدك'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                المبلغ المخصوم من الماكينة (ج.م) *
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={machineAmount}
                onChange={(e) => handleMachineAmountChange(e.target.value)}
                placeholder="0.00"
                className="input-field text-base font-bold text-slate-800"
              />
              <span className="text-[11px] text-slate-400 mt-0.5 block">الرصيد الفعلي المخصوم من الماكينة فوراً</span>
            </div>
          </div>

          {/* Live Profit Preview Box */}
          <div
            className={`p-3.5 rounded-xl border flex items-center justify-between ${
              profit >= 0 ? 'bg-emerald-50/80 border-emerald-200' : 'bg-rose-50/80 border-rose-200'
            }`}
          >
            <div>
              <span className="text-xs font-semibold text-slate-600">صافي ربح المعاملة:</span>
              <div className={`text-xl font-extrabold ${profit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {formatCurrency(profit)}
              </div>
            </div>
            <div className="text-left text-xs text-slate-500">
              {selectedMachine && (
                <span>
                  الرصيد بعد الخصم:{' '}
                  <strong className="text-slate-800">
                    {formatCurrency(selectedMachine.current_balance - numMachineAmount)}
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات (اختياري)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: رقم هاتف العميل، شحن كارت، فاتورة نت..."
              className="input-field"
            />
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary"
              disabled={createTxMutation.isPending}
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="btn-primary min-w-[130px]"
              disabled={createTxMutation.isPending}
            >
              {createTxMutation.isPending
                ? 'جاري الحفظ...'
                : isDeferred
                ? 'تسجيل كشحن آجل'
                : 'تأكيد المعاملة'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Add Wallet Sub-modal */}
      {showAddWalletModal && (
        <Modal
          isOpen={showAddWalletModal}
          onClose={() => setShowAddWalletModal(false)}
          title={paymentMethod === 'instapay' ? 'إضافة حساب إنستاباي جديد' : 'إضافة خط فودافون كاش جديد'}
          maxWidth="sm"
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                اسم الخط / الحساب المميز *
              </label>
              <input
                type="text"
                value={newWalletName}
                onChange={(e) => setNewWalletName(e.target.value)}
                placeholder={paymentMethod === 'instapay' ? 'مثال: إنستاباي المحل الرئيسي' : 'مثال: فودافون كاش 2 (خط الشخصي)'}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {paymentMethod === 'instapay' ? 'اسم المستخدم أو المعرف أو الرقم *' : 'رقم التليفون *'}
              </label>
              <input
                type="text"
                value={newWalletPhone}
                onChange={(e) => setNewWalletPhone(e.target.value)}
                placeholder={paymentMethod === 'instapay' ? 'مثال: shop@instapay أو 010...' : '01012345678'}
                className="input-field font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddWalletModal(false)}
                className="btn-secondary"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!newWalletName.trim() || !newWalletPhone.trim()) {
                    toast.error('يرجى ملء الاسم والرقم');
                    return;
                  }
                  createWalletMutation.mutate();
                }}
                disabled={createWalletMutation.isPending}
                className="btn-primary"
              >
                {createWalletMutation.isPending ? 'جاري الحفظ...' : 'حفظ الرقم'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
