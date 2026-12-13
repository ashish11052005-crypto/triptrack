import { useEffect, useState, useCallback } from 'react';
import { Wallet, FileDown, Sheet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { PageHeader, Card, Spinner, EmptyState, ErrorNote, Badge, btnSecondary } from '@/components/ui';
import { formatMoney, formatDate, num, statusLabel } from '@/lib/format';
import { exportCsv, exportExcel, tableHtml, printReport, ExportColumn } from '@/lib/exports';
import { DriverPayment, PaymentKind } from '@/lib/types';

export default function DriverPayments() {
  const { profile } = useAuth();
  const [payments, setPayments] = useState<DriverPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    const { data, error: err } = await supabase
      .from('driver_payments')
      .select('*')
      .eq('driver_id', profile.id)
      .order('paid_on', { ascending: false });
    if (err) setError(err.message);
    setPayments((data ?? []) as DriverPayment[]);
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const total = (k: PaymentKind) => payments.filter((p) => p.kind === k).reduce((s, p) => s + num(p.amount), 0);

  const exportColumns: ExportColumn<DriverPayment>[] = [
    { header: 'Paid on', value: (p) => p.paid_on },
    { header: 'Kind', value: (p) => statusLabel(p.kind) },
    { header: 'Amount', value: (p) => num(p.amount) },
    { header: 'Note', value: (p) => p.note ?? '' },
  ];

  const doExport = (k: 'csv' | 'excel' | 'pdf') => {
    if (k === 'csv') exportCsv(`my-payments-${new Date().toISOString().slice(0, 10)}.csv`, exportColumns, payments);
    else if (k === 'excel') exportExcel(`my-payments.xls`, 'My payments', exportColumns, payments);
    else
      printReport('My Payments', [
        { heading: `Total received: ${formatMoney(payments.reduce((s, p) => s + num(p.amount), 0))}`, tableHtml: tableHtml(exportColumns, payments) },
      ]);
  };

  return (
    <div>
      <PageHeader
        title="My payments"
        subtitle="Salary, advances and bonuses paid to you"
        actions={
          <>
            <button onClick={() => doExport('csv')} className={btnSecondary}><FileDown className="w-4 h-4" /> CSV</button>
            <button onClick={() => doExport('excel')} className={btnSecondary}><Sheet className="w-4 h-4" /> Excel</button>
            <button onClick={() => doExport('pdf')} className={btnSecondary}><FileDown className="w-4 h-4" /> PDF</button>
          </>
        }
      />
      <ErrorNote message={error} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 my-4">
        {(['salary', 'advance', 'bonus', 'deduction'] as PaymentKind[]).map((k) => (
          <Card key={k} className="p-3">
            <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{statusLabel(k)}</div>
            <div className="text-base font-bold text-slate-900">{formatMoney(total(k))}</div>
          </Card>
        ))}
      </div>
      <Card>
        {loading ? (
          <Spinner />
        ) : payments.length === 0 ? (
          <EmptyState icon={<Wallet className="w-10 h-10" />} message="No payments recorded yet." />
        ) : (
          <ul className="divide-y divide-slate-50">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between px-5 py-3 gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">
                    {statusLabel(p.kind)} · {formatDate(p.paid_on)}
                  </p>
                  {p.note && <p className="text-xs text-slate-500">{p.note}</p>}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <Badge tone={p.kind === 'deduction' ? 'rose' : p.kind === 'bonus' ? 'emerald' : 'slate'}>
                    {statusLabel(p.kind)}
                  </Badge>
                  <span className="font-semibold text-slate-900 text-sm">{formatMoney(p.amount)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
