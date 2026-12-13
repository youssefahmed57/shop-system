import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Smartphone,
  ArrowLeftRight,
  Users,
  Wallet,
  Receipt,
  BarChart3,
  Settings,
  Store,
  X,
} from 'lucide-react';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const navItems = [
    { to: '/', label: 'الرئيسية والماكينات', icon: LayoutDashboard },
    { to: '/transactions', label: 'العمليات والمعاملات', icon: ArrowLeftRight },
    { to: '/customers', label: 'العملاء والسلف', icon: Users },
    { to: '/cashbox', label: 'الدرج والمحافظ (كاش/إنستا)', icon: Wallet },
    { to: '/expenses', label: 'الخوارج والمصروفات', icon: Receipt },
    { to: '/reports', label: 'التقارير والأرباح', icon: BarChart3 },
    { to: '/settings', label: 'الإعدادات والنسخ', icon: Settings },
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm lg:hidden transition-opacity"
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 bottom-0 right-0 z-40 w-64 bg-slate-900 text-white flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Brand header */}
        <div className="h-16 flex items-center justify-between px-6 border-b border-slate-800 bg-slate-950/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white shadow-md">
              <Store className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-extrabold text-base leading-tight text-white">إدارة المتجر</h1>
              <p className="text-[11px] text-blue-400 font-medium">الماكينات والسلف</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation links */}
        <div className="flex-1 py-6 px-3 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => {
                  if (window.innerWidth < 1024) onClose();
                }}
                className={({ isActive }) =>
                  `flex items-center gap-3.5 px-4 py-3 rounded-xl text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-bold'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`
                }
              >
                <Icon className="w-5 h-5 flex-shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>

        {/* Footer info */}
        <div className="p-4 border-t border-slate-800/80 bg-slate-950/30 text-center">
          <p className="text-xs text-slate-400">نظام إدارة المحل المتكامل v1.0</p>
          <p className="text-[10px] text-slate-500 mt-0.5">يدعم فوري، أمان، كاش، وسلف العملاء</p>
        </div>
      </aside>
    </>
  );
};
