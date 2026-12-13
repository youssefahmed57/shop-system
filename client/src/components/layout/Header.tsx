import React, { useState } from 'react';
import { Menu, PlusCircle, LogOut, Calculator, Zap, DollarSign, UserCheck, Shield } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import toast from 'react-hot-toast';

interface HeaderProps {
  onToggleSidebar: () => void;
  onOpenQuickTx: () => void;
  onOpenAdminReplenish: () => void;
  onOpenAdminLoanPay: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onToggleSidebar,
  onOpenQuickTx,
  onOpenAdminReplenish,
  onOpenAdminLoanPay,
}) => {
  const { user, logout } = useAuth();
  const [isAccruing, setIsAccruing] = useState(false);

  const handleAccrueFees = async () => {
    setIsAccruing(true);
    try {
      const res = await api.post('/loans/accrue-fees');
      toast.success(res.data?.message || 'تم تحديث الفوائد اليومية للسلف بنجاح');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'حدث خطأ أثناء احتساب الرسوم');
    } finally {
      setIsAccruing(false);
    }
  };

  return (
    <header className="h-16 bg-white border-b border-slate-200/80 sticky top-0 z-30 px-3 lg:px-6 flex items-center justify-between shadow-xs">
      {/* Left side: Menu toggle + Admin Badge */}
      <div className="flex items-center gap-2.5">
        <button
          onClick={onToggleSidebar}
          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg lg:hidden"
          title="القائمة"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="hidden sm:flex items-center gap-2 text-xs font-bold text-slate-700 bg-slate-100/80 px-3 py-1.5 rounded-full border border-slate-200">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>لوحة الأدمن النشطة</span>
        </div>
      </div>

      {/* Right side: Admin Quick Action Buttons */}
      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Admin Quick Action: Replenish Machine */}
        <button
          onClick={onOpenAdminReplenish}
          className="btn-secondary !bg-amber-50 hover:!bg-amber-100 text-amber-900 border border-amber-200 !py-1.5 !px-2.5 sm:!px-3 text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs"
          title="شحن رصيد ماكينة الدفع"
        >
          <Zap className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
          <span className="hidden md:inline">شحن ماكينة</span>
        </button>

        {/* Admin Quick Action: Loan Payment */}
        <button
          onClick={onOpenAdminLoanPay}
          className="btn-secondary !bg-emerald-50 hover:!bg-emerald-100 text-emerald-900 border border-emerald-200 !py-1.5 !px-2.5 sm:!px-3 text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs"
          title="سداد سلفة لعميل مستلف"
        >
          <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
          <span className="hidden md:inline">سداد مستلف</span>
        </button>

        {/* Quick Transaction Action */}
        <button
          onClick={onOpenQuickTx}
          className="btn-primary !py-1.5 !px-2.5 sm:!px-3 text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm"
          title="تسجيل عملية سريعة كاش/ماكينة"
        >
          <PlusCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>عملية جديدة</span>
        </button>

        {/* User profile & logout */}
        <div className="flex items-center gap-2 border-r border-slate-200 pr-2 sm:pr-3">
          <div className="hidden lg:flex flex-col text-left text-xs">
            <span className="font-bold text-slate-800 leading-tight">{user?.full_name || user?.username}</span>
            <span className="text-slate-400 text-[10px]">المدير</span>
          </div>

          <button
            onClick={logout}
            className="p-1.5 sm:p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
            title="تسجيل الخروج"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
