import { format, parseISO } from 'date-fns';
import { ar } from 'date-fns/locale';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ServiceType } from '../types';

export function formatCurrency(amount: number | string | undefined | null, currency = 'ج.م'): string {
  const num = typeof amount === 'number' ? amount : Number(amount) || 0;
  return `${num.toLocaleString('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${currency}`;
}

export function formatDate(dateString: string | undefined | null, includeTime = false): string {
  if (!dateString) return '-';
  try {
    const cleanDate = dateString.replace(' ', 'T');
    const date = parseISO(cleanDate);
    if (isNaN(date.getTime())) return dateString;
    return format(date, includeTime ? 'yyyy/MM/dd - hh:mm a' : 'yyyy/MM/dd', { locale: ar });
  } catch (e) {
    return dateString;
  }
}

export const SERVICE_MAP: Record<ServiceType, { label: string; color: string; bg: string }> = {
  mobile_recharge: {
    label: 'شحن رصيد وكروت',
    color: 'text-emerald-700',
    bg: 'bg-emerald-50 border-emerald-200',
  },
  vodafone_cash: {
    label: 'فودافون كاش',
    color: 'text-rose-700',
    bg: 'bg-rose-50 border-rose-200',
  },
  instapay: {
    label: 'إنستاباي (InstaPay)',
    color: 'text-purple-700',
    bg: 'bg-purple-50 border-purple-200',
  },
  visa: {
    label: 'فيزا وماستركارد',
    color: 'text-blue-700',
    bg: 'bg-blue-50 border-blue-200',
  },
  electricity: {
    label: 'شحن عداد الكهرباء',
    color: 'text-amber-700',
    bg: 'bg-amber-50 border-amber-200',
  },
  water: {
    label: 'فواتير المياه',
    color: 'text-cyan-700',
    bg: 'bg-cyan-50 border-cyan-200',
  },
  gas: {
    label: 'شحن كارت الغاز',
    color: 'text-orange-700',
    bg: 'bg-orange-50 border-orange-200',
  },
  other: {
    label: 'خدمات متنوعة',
    color: 'text-slate-700',
    bg: 'bg-slate-100 border-slate-200',
  },
};

export const PAYMENT_METHODS_MAP: Record<string, { label: string; color: string; bg: string }> = {
  cash: {
    label: 'نقدي (الخزينة كاش)',
    color: 'text-emerald-700',
    bg: 'bg-emerald-50 border-emerald-200',
  },
  vodafone_cash: {
    label: 'فودافون كاش',
    color: 'text-rose-700',
    bg: 'bg-rose-50 border-rose-200',
  },
  instapay: {
    label: 'إنستاباي (InstaPay)',
    color: 'text-purple-700',
    bg: 'bg-purple-50 border-purple-200',
  },
  visa: {
    label: 'فيزا وبطاقة بنكية',
    color: 'text-blue-700',
    bg: 'bg-blue-50 border-blue-200',
  },
  other: {
    label: 'أخرى إلكترونية',
    color: 'text-slate-700',
    bg: 'bg-slate-100 border-slate-200',
  },
};

export const EXPENSE_CATEGORIES: Record<string, string> = {
  general: 'مصروفات عامة',
  rent: 'إيجار المحل',
  electricity: 'كهرباء وإنارة',
  hospitality: 'بوفيه وضيافة',
  maintenance: 'صيانة وتطوير',
  salary: 'رواتب وسلف عاملين',
  stationery: 'أدوات ومطبوعات',
  other: 'أخرى',
};

export const CASHBOX_CATEGORIES: Record<string, string> = {
  manual_in: 'إيداع نقدي يدوي',
  manual_out: 'سحب نقدي يدوي',
  machine_replenishment: 'شحن رصيد ماكينة',
  loan_disbursement: 'صرف سلفة لعميل',
  loan_payment: 'تحصيل سلفة من عميل',
  expense: 'تسجيل مصروف',
  reconciliation: 'تسوية وجرد الخزينة',
  other: 'حركة أخرى',
};

export function exportTableToExcel(data: any[], fileName: string, sheetName = 'Sheet1') {
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${fileName}.xlsx`);
}

export function printHtmlSection(elementId: string) {
  const content = document.getElementById(elementId);
  if (!content) return;
  const printWindow = window.open('', '', 'width=900,height=700');
  if (!printWindow) return;
  printWindow.document.write(`
    <html dir="rtl" lang="ar">
      <head>
        <title>طباعة تقرير</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet" />
        <style>
          body { font-family: 'Cairo', sans-serif; direction: rtl; padding: 20px; color: #1e293b; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          th, td { border: 1px solid #cbd5e1; padding: 8px 12px; text-align: right; }
          th { background-color: #f1f5f9; font-weight: 700; }
          .title { font-size: 20px; font-weight: bold; margin-bottom: 10px; color: #1e3a8a; }
          .meta { font-size: 13px; color: #64748b; margin-bottom: 20px; }
        </style>
      </head>
      <body>
        ${content.innerHTML}
      </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => {
    printWindow.print();
    printWindow.close();
  }, 250);
}
