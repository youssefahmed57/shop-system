import React, { useState } from 'react';
import { Outlet, Navigate } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { QuickTransactionModal } from '../transactions/QuickTransactionModal';
import { AdminReplenishModal } from '../common/AdminReplenishModal';
import { AdminLoanPayModal } from '../common/AdminLoanPayModal';
import { useAuth } from '../../context/AuthContext';
import { LoadingSpinner } from '../common/LoadingSpinner';

export const Layout: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quickTxOpen, setQuickTxOpen] = useState(false);
  const [adminReplenishOpen, setAdminReplenishOpen] = useState(false);
  const [adminLoanPayOpen, setAdminLoanPayOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingSpinner message="جاري تجهيز النظام..." size="lg" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:mr-64 transition-all">
        <Header
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          onOpenQuickTx={() => setQuickTxOpen(true)}
          onOpenAdminReplenish={() => setAdminReplenishOpen(true)}
          onOpenAdminLoanPay={() => setAdminLoanPayOpen(true)}
        />

        <main className="flex-1 p-3 sm:p-5 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Global Quick Transaction Modal */}
      <QuickTransactionModal
        isOpen={quickTxOpen}
        onClose={() => setQuickTxOpen(false)}
      />

      {/* Global Admin Machine Replenish Modal */}
      <AdminReplenishModal
        isOpen={adminReplenishOpen}
        onClose={() => setAdminReplenishOpen(false)}
      />

      {/* Global Admin Loan Repayment Modal */}
      <AdminLoanPayModal
        isOpen={adminLoanPayOpen}
        onClose={() => setAdminLoanPayOpen(false)}
      />
    </div>
  );
};
