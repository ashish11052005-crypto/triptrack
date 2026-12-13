import { useEffect, useState, useCallback, FormEvent } from 'react';
import { Plus, Trash2, FileText, Loader2, Paperclip, ExternalLink } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary, Spinner, EmptyState, ErrorNote } from '@/components/ui';
import { formatMoney, formatDate, todayISO } from '@/lib/format';
import { Bill } from '@/lib/types';

export default function Bills() {
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [billDate, setBillDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('bills')
      .select('*')
      .order('bill_date', { ascending: false });
    if (err) setError(err.message);
    setBills((data ?? []) as Bill[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setTitle('');
    setVendor('');
    setAmount('');
    setBillDate(todayISO());
    setNote('');
    setFile(null);
    setError('');
    setModalOpen(true);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      let filePath: string | null = null;
      if (file) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        filePath = `${user?.id}/${Date.now()}-${file.name}`;
        const { error: upErr } = await supabase.storage.from('bills').upload(filePath, file);
        if (upErr) throw upErr;
      }
      const { error: err } = await supabase.from('bills').insert({
        title: title.trim(),
        vendor: vendor || null,
        amount: amount ? parseFloat(amount) : null,
        bill_date: billDate,
        file_path: filePath,
        note: note || null,
      });
      if (err) throw err;
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (b: Bill) => {
    if (!confirm(`Delete bill "${b.title}"? The stored file is removed too.`)) return;
    setError('');
    if (b.file_path) {
      const { error: rmErr } = await supabase.storage.from('bills').remove([b.file_path]);
      if (rmErr) {
        setError('Could not delete the stored file: ' + rmErr.message);
        return;
      }
    }
    const { error: err } = await supabase.from('bills').delete().eq('id', b.id);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  };

  const viewFile = async (b: Bill) => {
    if (!b.file_path) return;
    const { data, error: err } = await supabase.storage.from('bills').createSignedUrl(b.file_path, 300);
    if (err || !data) {
      setError('Could not open the file: ' + (err?.message ?? 'unknown error'));
      return;
    }
    window.open(data.signedUrl, '_blank');
  };

  return (
    <div>
      <PageHeader
        title="Private bill storage"
        subtitle="Upload and keep bills, receipts and documents (admins only)"
        actions={
          <button onClick={openCreate} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Add bill
          </button>
        }
      />
      <ErrorNote message={error} />
      <Card className="mt-4">
        {loading ? (
          <Spinner />
        ) : bills.length === 0 ? (
          <EmptyState icon={<FileText className="w-10 h-10" />} message="No bills stored yet." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {bills.map((b) => (
              <li key={b.id} className="flex items-center gap-4 px-5 py-3">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5 text-slate-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-900 text-sm truncate">{b.title}</p>
                  <p className="text-xs text-slate-500">
                    {b.vendor ? `${b.vendor} · ` : ''}
                    {formatDate(b.bill_date)}
                    {b.amount != null ? ` · ${formatMoney(b.amount)}` : ''}
                  </p>
                </div>
                {b.file_path && (
                  <button onClick={() => viewFile(b)} className="p-2 text-slate-400 hover:text-teal-700" title="View file" aria-label="View file">
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}
                <button onClick={() => remove(b)} className="p-2 text-slate-400 hover:text-rose-600" aria-label="Delete">
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={modalOpen} title="Add bill" onClose={() => setModalOpen(false)}>
        <form onSubmit={onSubmit} className="space-y-4">
          <ErrorNote message={error} />
          <Field label="Title">
            <input required className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Diesel receipt" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Vendor">
              <input className={inputCls} value={vendor} onChange={(e) => setVendor(e.target.value)} />
            </Field>
            <Field label="Amount">
              <input type="number" min="0" step="0.01" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Bill date">
              <input type="date" required className={inputCls} value={billDate} onChange={(e) => setBillDate(e.target.value)} />
            </Field>
            <Field label="Attachment (image or PDF)">
              <input
                type="file"
                accept="image/*,application/pdf"
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-700 hover:file:bg-slate-200"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </Field>
          </div>
          <Field label="Note">
            <textarea rows={2} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Save bill
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
