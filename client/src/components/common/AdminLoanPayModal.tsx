import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from './Modal';
import { api } from '../../lib/api';
import { Loan, PaymentMethod } from '../../types';
import { formatCurrency, formatDate, PAYMENT_METHODS_MAP } from '../../lib/utils';
import { DollarSign, UserCheck, ShieldCheck, CheckCircle2, Clock, Calculator } from 'lucide-react';
import toast from 'react-hot-toast';

interface AdminLoanPayModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultLoanId?: number;
}

export const AdminLoanPayModal: React.FC<AdminLoanPayModalProps> = ({
  isOpen,
  onClose,
  defaultLoanId,
}) => {
  const queryClient = useQueryClient();
  const [selectedLoanId, setSelectedLoanId] = useState<number | ''>('');
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [adminPassword, setAdminPassword] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Fetch all active loans
  const { data: activeLoans = [], isLoading } = useQuery<Loan[]>({
    queryKey: ['active-loans-for-pay'],
    queryFn: async () => (await api.get('/loans?status=active')).data,
    enabled: isOpen,
  });

  useEffect(() => {
    if (defaultLoanId) {
      setSelectedLoanId(defaultLoanId);
    } else if (activeLoans.length > 0 && (selectedLoanId === '' || !activeLoans.some(l => l.id === selectedLoanId))) {
      setSelectedLoanId(activeLoans[0].id);
    }
  }, [defaultLoanId, activeLoans, selectedLoanId]);

  const selectedLoan = activeLoans.find((l) => l.id === Number(selectedLoanId));
  const principal = selectedLoan ? Number(selectedLoan.remaining_principal) : 0;
  const fees = selectedLoan ? Number(selectedLoan.accrued_fees) : 0;
  const totalDebt = principal + fees;
  const numPay = parseFloat(paymentAmount) || 0;

  // Breakdown of payment: fees first, then principal
  const payFee = Math.min(numPay, fees);
  const payPrincipal = Math.min(Math.max(0, numPay - payFee), principal);
  const remainingAfter = Math.max(0, totalDebt - numPay);

  const payMutation = useMutation({
    mutationFn: async () => {
      if (!selectedLoanId) return;
      return (
        await api.post(`/loans/${selectedLoanId}/pay`, {
          total_payment: numPay,
          payment_method: paymentMethod,
          notes: notes.trim() || undefined,
          admin_password: adminPassword,
        })
      ).data;
    },
    onSuccess: (updatedLoan) => {
      queryClient.invalidateQueries({ queryKey: ['loans'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['cashbox'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success(
        `تم تسجيل سداد ${formatCurrency(numPay)} للعميل (${selectedLoan?.customer_name || ''}) بنجاح وإيداعه بالخزينة`
      );
      handleClose();
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'فشل تسجيل السداد');
    },
  });

  const handleClose = () => {
    setPaymentAmount('');
    setNotes('');
    setAdminPassword('');
    onClose();
  };

  const handlePayFull = () => {
    setPaymentAmount(String(totalDebt));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoanId) {
      toast.error('يرجى اختيار العميل أو السلفة');
      return;
    }
    if (numPay <= 0) {
      toast.error('يرجى إدخال مبلغ سداد صحيح');
      return;
    }
    if (!adminPassword) {
      toast.error('يرجى إدخال كلمة مرور المدير لتأكيد عملية السداد');
      return;
    }
    payMutation.mutate();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="💰 سداد مستلف / تحصيل سلفة (إدارة النظام)"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isLoading ? (
          <div className="py-8 text-center text-slate-400 text-xs">جاري تحميل السلف النشطة...</div>
        ) : activeLoans.length === 0 ? (
          <div className="p-6 text-center bg-slate-50 rounded-2xl border border-slate-200">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <h4 className="font-bold text-slate-800 text-sm">لا توجد سلف نشطة حالياً</h4>
            <p className="text-xs text-slate-500 mt-1">جميع سلف العملاء مسددة بالكامل، بارك الله فيك!</p>
          </div>
        ) : (
          <>
            {/* Select Customer / Loan */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                اختر العميل المستلف *
              </label>
              <select
                value={selectedLoanId}
                onChange={(e) => {
                  setSelectedLoanId(Number(e.target.value));
                  setPaymentAmount('');
                }}
                className="input-field text-sm font-bold"
              >
                {activeLoans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.customer_name} {l.customer_phone ? `(${l.customer_phone})` : ''} - متبقي عليه: {formatCurrency(Number(l.remaining_principal) + Number(l.accrued_fees))}
                  </option>
                ))}
              </select>
            </div>

            {/* Selected Loan Details Summary Card */}
            {selectedLoan && (
              <div className="bg-gradient-to-tr from-slate-50 to-blue-50/50 p-4 rounded-xl border border-blue-100 text-xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-blue-600" />
                    <span className="font-bold text-slate-800">{selectedLoan.customer_name}</span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono">
                    تاريخ السلفة: {selectedLoan.loan_start_date}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-bold text-slate-500 block">أصل المبلغ المتبقي</span>
                    <span className="font-mono font-black text-slate-800 text-sm block mt-0.5">
                      {formatCurrency(principal)}
                    </span>
                  </div>

                  <div className="bg-amber-50/70 p-2.5 rounded-lg border border-amber-200">
                    <span className="text-[10px] font-bold text-amber-700 block">الفوائد المتراكمة</span>
                    <span className="font-mono font-black text-amber-800 text-sm block mt-0.5">
                      {formatCurrency(fees)}
                    </span>
                  </div>

                  <div className="bg-rose-50/70 p-2.5 rounded-lg border border-rose-200">
                    <span className="text-[10px] font-bold text-rose-700 block">إجمالي الدين المطلوب</span>
                    <span className="font-mono font-black text-rose-800 text-sm block mt-0.5">
                      {formatCurrency(totalDebt)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                  <span>
                    الفائدة اليومية:{' '}
                    <strong>
                      {selectedLoan.daily_fee_type === 'percentage'
                        ? `${selectedLoan.daily_fee_value}% يومياً`
                        : `${formatCurrency(selectedLoan.daily_fee_value)} يومياً`}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={handlePayFull}
                    className="text-blue-700 hover:text-blue-800 font-bold underline cursor-pointer"
                  >
                    تحديد سداد الدين بالكامل ({formatCurrency(totalDebt)})
                  </button>
                </div>
              </div>
            )}

            {/* Payment Input */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-700">مبلغ السداد المقبوض نقداً (ج.م) *</label>
                <button
                  type="button"
                  onClick={handlePayFull}
                  className="text-[11px] text-blue-600 hover:underline font-bold"
                >
                  سداد كامل المبلغ
                </button>
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  autoFocus
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  placeholder="المبلغ المدفوع كاش"
                  className="input-field text-xl font-bold font-mono text-emerald-700 pr-3 pl-14 py-2.5"
                />
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 text-xs font-bold">
                  ج.م
                </div>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                طريقة استلام مبلغ السداد
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {(['cash', 'vodafone_cash', 'instapay', 'visa', 'other'] as PaymentMethod[]).map((key) => {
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
              <span className="text-[11px] text-slate-400 mt-1 block">
                {paymentMethod === 'cash'
                  ? '✓ سيتم إضافة المبلغ مباشرة إلى درج الخزينة كاش.'
                  : '⚡ سداد إلكتروني — لن يضاف إلى درج الكاش ويسجل في كشف تسوية القناة.'}
              </span>
            </div>

            {/* Payment Breakdown Preview */}
            {numPay > 0 && selectedLoan && (
              <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 text-xs space-y-1.5">
                <div className="flex justify-between font-bold text-emerald-900">
                  <span>توزيع السداد:</span>
                  <span>{numPay >= totalDebt ? 'سداد كامل ويتم إغلاق السلفة' : 'سداد جزئي'}</span>
                </div>
                <div className="flex justify-between text-slate-600 text-[11px]">
                  <span>خصم من الفوائد المتراكمة أولاً:</span>
                  <span className="font-mono font-bold text-amber-700">-{formatCurrency(payFee)}</span>
                </div>
                <div className="flex justify-between text-slate-600 text-[11px]">
                  <span>خصم من أصل السلفة:</span>
                  <span className="font-mono font-bold text-emerald-700">-{formatCurrency(payPrincipal)}</span>
                </div>
                <div className="border-t border-emerald-200 pt-1 flex justify-between font-black text-slate-800">
                  <span>المتبقي على العميل بعد السداد:</span>
                  <span className={`font-mono ${remainingAfter === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {formatCurrency(remainingAfter)}
                  </span>
                </div>
              </div>
            )}

            {/* Notes */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                ملاحظات أو بيان السداد (اختياري)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: سداد قسط نقداً، تحويل..."
                className="input-field text-xs"
              />
            </div>

            {/* Admin Password Field */}
            <div className="bg-amber-50/80 p-3 rounded-xl border border-amber-200">
              <label className="block text-xs font-bold text-amber-900 mb-1 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                <span>كلمة مرور المدير لتأكيد السداد * (خاص بالإدارة)</span>
              </label>
              <input
                type="password"
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="أدخل كلمة مرور الإدارة لتأكيد السداد..."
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
                disabled={payMutation.isPending || numPay <= 0}
                className="btn-success !text-xs sm:!text-sm font-bold flex items-center gap-1.5 shadow-sm"
              >
                <DollarSign className="w-4 h-4" />
                <span>
                  {payMutation.isPending
                    ? 'جاري تسجيل السداد...'
                    : `تأكيد استلام السداد (${formatCurrency(numPay)})`}
                </span>
              </button>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
};
