import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Settings,
  Store,
  Lock,
  Download,
  Upload,
  Shield,
  CheckCircle2,
  Database,
  Save,
  Server,
  Trash2,
  AlertTriangle,
  RotateCcw
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { Modal } from '../components/common/Modal';
import toast from 'react-hot-toast';

export const SettingsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  // Settings state
  const [shopName, setShopName] = useState('');
  const [currency, setCurrency] = useState('ج.م');
  const [timezone, setTimezone] = useState('Africa/Cairo');

  // Change password state
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Fetch settings
  const { data: settings, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await api.get('/settings')).data,
  });

  useEffect(() => {
    if (settings) {
      if (settings.shop_name) setShopName(settings.shop_name);
      if (settings.currency) setCurrency(settings.currency);
      if (settings.timezone) setTimezone(settings.timezone);
    }
  }, [settings]);

  // Save settings mutation
  const saveSettingsMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.put('/settings', {
          shop_name: shopName.trim(),
          currency: currency.trim(),
          timezone: timezone.trim(),
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast.success('تم حفظ إعدادات المحل بنجاح');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'فشل حفظ الإعدادات'),
  });

  // Change password mutation
  const changePasswordMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/auth/change-password', {
          old_password: oldPassword,
          new_password: newPassword,
        })
      ).data;
    },
    onSuccess: () => {
      toast.success('تم تغيير كلمة المرور بنجاح');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    },
    onError: (err: any) =>
      toast.error(err.response?.data?.error || 'فشل تغيير كلمة المرور، تأكد من كلمة المرور الحالية'),
  });

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 4) {
      toast.error('كلمة المرور الجديدة يجب ألا تقل عن 4 أحرف');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('كلمة المرور وتأكيدها غير متطابقين');
      return;
    }
    changePasswordMutation.mutate();
  };

  const [isRestoring, setIsRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reset operations state
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');

  const resetMutation = useMutation({
    mutationFn: async () => {
      return (
        await api.post('/settings/reset-operations', {
          admin_password: resetPassword,
        })
      ).data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries();
      toast.success(data?.message || 'تم تصفير جميع العمليات والحركات بنجاح');
      setResetModalOpen(false);
      setResetPassword('');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'فشل تصفير العمليات، تأكد من كلمة مرور المدير');
    },
  });

  const handleDownloadBackup = async () => {
    try {
      const response = await api.get('/settings/backup', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      link.href = url;
      link.setAttribute('download', `shop_backup_${timestamp}.db`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('تم تنزيل نسخة احتياطية من قاعدة البيانات بنجاح');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'فشل تنزيل النسخة الاحتياطية');
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!confirm('تحذير: استعادة النسخة الاحتياطية ستستبدل قاعدة البيانات الحالية بالكامل. هل تريد المتابعة؟')) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsRestoring(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = (reader.result as string).split(',')[1];
        await api.post('/settings/restore', { backup_base64: base64 });
        toast.success('تمت استعادة قاعدة البيانات بنجاح!');
        queryClient.invalidateQueries();
      } catch (err: any) {
        toast.error(err.response?.data?.error || 'فشل استعادة قاعدة البيانات');
      } finally {
        setIsRestoring(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      toast.error('فشل قراءة ملف النسخة الاحتياطية');
      setIsRestoring(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsDataURL(file);
  };

  if (isLoading) {
    return <LoadingSpinner message="جاري تحميل الإعدادات..." size="lg" />;
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-800">إعدادات النظام والمتجر</h2>
          <p className="text-xs text-slate-500 mt-1">
            تخصيص اسم المحل، تغيير كلمة مرور الإدارة، وتحميل النسخ الاحتياطية لقاعدة البيانات
          </p>
        </div>
      </div>

      {/* General Store Settings */}
      <div className="card space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Store className="w-5 h-5 text-blue-600" />
          <h3 className="text-base font-bold text-slate-800">بيانات المحل الأساسية</h3>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveSettingsMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">اسم المحل أو المنشأة</label>
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="مثال: متجر الخدمات المالية"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">رمز العملة الافتراضية</label>
              <input
                type="text"
                required
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                placeholder="مثال: ج.م"
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">المنطقة الزمنية</label>
            <input
              type="text"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="input-field font-mono text-xs"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saveSettingsMutation.isPending}
              className="btn-primary"
            >
              <Save className="w-4 h-4" />
              <span>{saveSettingsMutation.isPending ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Change Password */}
      <div className="card space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Lock className="w-5 h-5 text-amber-600" />
          <h3 className="text-base font-bold text-slate-800">أمان الحساب وكلمة المرور</h3>
        </div>

        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">كلمة المرور الحالية *</label>
              <input
                type="password"
                required
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="••••••"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">كلمة المرور الجديدة *</label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">تأكيد كلمة المرور الجديدة *</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••"
                className="input-field"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={changePasswordMutation.isPending}
              className="btn-secondary !bg-amber-50 hover:!bg-amber-100 text-amber-800 font-bold border border-amber-200"
            >
              <Lock className="w-4 h-4" />
              <span>{changePasswordMutation.isPending ? 'جاري التغيير...' : 'تغيير كلمة المرور'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Database Backup & Maintenance */}
      <div className="card space-y-4 bg-gradient-to-tr from-slate-50 to-blue-50/30 border-blue-100">
        <div className="flex items-center gap-2 border-b border-slate-200/80 pb-3">
          <Database className="w-5 h-5 text-indigo-600" />
          <h3 className="text-base font-bold text-slate-800">النسخ الاحتياطي لقاعدة البيانات</h3>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          يتم حفظ كافة المعاملات وحركات الماكينات وسلف العملاء محلياً في قاعدة بيانات SQLite سريعة وآمنة.
          يمكنك في أي وقت تنزيل نسخة احتياطية كاملة من قاعدة البيانات لحفظها خارج الجهاز.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div className="text-xs text-slate-500 font-mono bg-white px-3 py-1.5 rounded-lg border border-slate-200">
            الملف: <strong>data/shop.db</strong>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              accept=".db"
              onChange={handleRestoreFile}
              className="hidden"
            />

            <button
              type="button"
              disabled={isRestoring}
              onClick={() => fileInputRef.current?.click()}
              className="btn-secondary !bg-amber-50 hover:!bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold"
            >
              <Upload className="w-4 h-4 text-amber-600" />
              <span>{isRestoring ? 'جاري الاستعادة...' : 'استعادة نسخة احتياطية (.db)'}</span>
            </button>

            <button onClick={handleDownloadBackup} className="btn-primary !bg-indigo-600 hover:!bg-indigo-700 text-xs">
              <Download className="w-4 h-4" />
              <span>تنزيل نسخة احتياطية (.db)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Danger Zone: Reset Operations */}
      <div className="card space-y-4 border-rose-200 bg-rose-50/20">
        <div className="flex items-center gap-2 border-b border-rose-100 pb-3">
          <AlertTriangle className="w-5 h-5 text-rose-600" />
          <h3 className="text-base font-bold text-rose-900">تصفير العمليات والبيانات المالية (للمدير فقط)</h3>
        </div>

        <p className="text-xs text-rose-700 leading-relaxed">
          يقوم هذا الإجراء بحذف جميع المعاملات المسجلة، السلف، حركات الخزينة، المصروفات، وتصفير أرصدة الماكينات إلى الصفر للبدء من جديد.
          يتطلب هذا الإجراء إدخال كلمة مرور المدير لتأكيده.
        </p>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={() => setResetModalOpen(true)}
            className="btn-danger !text-xs font-bold flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            <span>تصفير جميع العمليات والحركات...</span>
          </button>
        </div>
      </div>

      {/* Reset Modal */}
      <Modal
        isOpen={resetModalOpen}
        onClose={() => {
          setResetModalOpen(false);
          setResetPassword('');
        }}
        title="⚠️ تأكيد تصفير جميع العمليات والحسابات"
        maxWidth="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!resetPassword) {
              toast.error('يرجى إدخال كلمة مرور المدير');
              return;
            }
            resetMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 leading-relaxed">
            <strong>تحذير هام:</strong> سيتم مسح كافة حركات المعاملات، السلف، المصروفات، وتصفير عدادات الماكينات والخزينة تماماً. لا يمكن التراجع عن هذا الإجراء إلا باستعادة نسخة احتياطية.
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              أدخل كلمة مرور المدير لتأكيد التصفير *
            </label>
            <input
              type="password"
              required
              autoFocus
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="أدخل كلمة مرور المدير..."
              className="input-field text-xs font-mono"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setResetModalOpen(false);
                setResetPassword('');
              }}
              className="btn-secondary !text-xs"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={resetMutation.isPending || !resetPassword}
              className="btn-danger !text-xs font-bold flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>{resetMutation.isPending ? 'جاري التصفير...' : 'تأكيد التصفير ومسح الحركات'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
