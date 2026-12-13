import { useEffect, useState, useCallback, FormEvent } from 'react';
import { AlertCircle, CalendarClock, Bell, Plus, Route, FileText } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  PageHeader, Card, Modal, Field, inputCls, btnPrimary, btnSecondary,
  Spinner, EmptyState, ErrorNote,
} from '@/components/ui';
import { formatDate, formatMoney, num, todayISO } from '@/lib/format';
import { Party, TripWithRefs, Invoice, CollectionReminder } from '@/lib/types';

interface ReminderRow extends CollectionReminder {
  parties: { party_name: string } | null;
}

export default function UnpaidTrips() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [uninvoiced, setUninvoiced] = useState<TripWithRefs[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [reminders, setReminders] = useState<ReminderRow[]>([]);

  // reminder modal
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');
  const [reminderParty, setReminderParty] = useState('');
  const [reminderInvoice, setReminderInvoice] = useState('');
  const [reminderDate, setReminderDate] = useState(todayISO());
  const [reminderNote, setReminderNote] = useState('');
  const [nextFollowUp, setNextFollowUp] = useState('');

  const today = todayISO();

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const [tripRes, partyRes, invRes, remRes] = await Promise.all([
      supabase
        .from('trips')
        .select('*, profiles!trips_driver_id_fkey(full_name), vehicles(registration_number)')
        .eq('status', 'completed')
        .order('scheduled_date', { ascending: false })
        .limit(500),
      supabase.from('parties').select('*').order('party_name'),
      supabase.from('invoices').select('*').order('due_date'),
      supabase.from('collection_reminders').select('*, parties(party_name)').order('reminder_date', { ascending: false }).limit(200),
    ]);
    if (tripRes.error || remRes.error) setError('Could not load collection data.');
    setParties((partyRes.data ?? []) as Party[]);
    setInvoices((invRes.data ?? []) as Invoice[]);
    setReminders((remRes.data ?? []) as ReminderRow[]);

    // uninvoiced completed trips
    const { data: lineData } = await supabase.from('invoice_lines').select('trip_id');
    const invoicedIds = new Set((lineData ?? []).map((l: { trip_id: string }) => l.trip_id));
    const allCompleted = (tripRes.data ?? []) as TripWithRefs[];
    const notInvoiced = allCompleted.filter((t) => !invoicedIds.has(t.id));
    setUninvoiced(notInvoiced);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  // overdue / due-soon invoices
  const overdueInvoices = invoices.filter(
    (i) => i.due_date && i.due_date < today && !['paid', 'cancelled', 'draft'].includes(i.status) && num(i.balance_due) > 0
  );
  const upcomingInvoices = invoices.filter(
    (i) => i.due_date && i.due_date >= today && !['paid', 'cancelled', 'draft'].includes(i.status) && num(i.balance_due) > 0
  );
  const partyName = (id: string) => parties.find((p) => p.id === id)?.party_name ?? '—';

  const uninvoicedByParty = new Map<string, TripWithRefs[]>();
  uninvoiced.forEach((t) => {
    if (!t.party_id) return;
    const arr = uninvoicedByParty.get(t.party_id) ?? [];
    arr.push(t);
    uninvoicedByParty.set(t.party_id, arr);
  });

  const totalUninvoicedValue = uninvoiced.reduce((s, t) => s + num(t.freight_amount) + num(t.additional_income ?? 0), 0);
  const totalOverdueValue = overdueInvoices.reduce((s, i) => s + num(i.balance_due), 0);

  const openReminder = (partyId?: string, invoiceId?: string) => {
    setReminderParty(partyId ?? '');
    setReminderInvoice(invoiceId ?? '');
    setReminderDate(todayISO());
    setReminderNote('');
    setNextFollowUp('');
    setModalError('');
    setModalOpen(true);
  };

  const saveReminder = async (e: FormEvent) => {
    e.preventDefault();
    if (!reminderNote.trim()) { setModalError('Reminder note is required.'); return; }
    setBusy(true); setModalError('');
    const { error: err } = await supabase.from('collection_reminders').insert({
      party_id: reminderParty,
      invoice_id: reminderInvoice || null,
      reminder_date: reminderDate,
      note: reminderNote.trim(),
      next_follow_up: nextFollowUp || null,
    });
    setBusy(false);
    if (err) { setModalError(err.message); return; }
    setModalOpen(false);
    await load();
  };

  return (
    <div>
      <PageHeader
        title="Unpaid trips & collections"
        subtitle="Completed trips not yet invoiced, overdue invoices and follow-up reminders"
        actions={
          <button onClick={() => openReminder()} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Add reminder
          </button>
        }
      />
      <ErrorNote message={error} />

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">Uninvoiced trips</div>
          <div className="text-xl font-bold text-slate-900">{uninvoiced.length}</div>
          <div className="text-xs text-slate-500 mt-1">Value: {formatMoney(totalUninvoicedValue)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">Overdue invoices</div>
          <div className={`text-xl font-bold ${overdueInvoices.length > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
            {overdueInvoices.length}
          </div>
          <div className="text-xs text-rose-500 mt-1">Due: {formatMoney(totalOverdueValue)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">Upcoming due dates</div>
          <div className="text-xl font-bold text-amber-600">{upcomingInvoices.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">Reminders logged</div>
          <div className="text-xl font-bold text-slate-900">{reminders.length}</div>
        </Card>
      </div>

      {loading ? <Spinner /> : (
        <div className="space-y-6">
          {/* Uninvoiced trips grouped by party */}
          <Card>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
              <Route className="w-5 h-5 text-slate-500" />
              <h2 className="font-semibold text-slate-900">Completed trips not yet invoiced</h2>
            </div>
            {uninvoiced.length === 0 ? (
              <EmptyState icon={<FileText className="w-10 h-10" />} message="All completed trips have been invoiced." />
            ) : (
              <div className="divide-y divide-slate-50">
                {[...uninvoicedByParty.entries()].map(([partyId, trips]) => (
                  <div key={partyId} className="px-5 py-3">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-semibold text-slate-900">{partyName(partyId)}</h3>
                      <span className="text-sm font-medium text-rose-600">
                        {formatMoney(trips.reduce((s, t) => s + num(t.freight_amount), 0))} unbilled
                      </span>
                    </div>
                    <ul className="space-y-1">
                      {trips.map((t) => (
                        <li key={t.id} className="flex justify-between text-sm text-slate-600">
                          <span>#{t.trip_number} · {t.origin} → {t.destination} · {formatDate(t.scheduled_date)}</span>
                          <span className="font-medium">{formatMoney(t.freight_amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {uninvoiced.some((t) => !t.party_id) && (
                  <div className="px-5 py-3 text-xs text-amber-700 bg-amber-50">
                    Some completed trips have no party assigned and cannot be invoiced. Edit them to set a party.
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* Overdue invoices */}
          <Card>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-rose-500" />
              <h2 className="font-semibold text-slate-900">Overdue invoices</h2>
            </div>
            {overdueInvoices.length === 0 ? (
              <EmptyState icon={<AlertCircle className="w-10 h-10" />} message="No overdue invoices. All caught up." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                      <th className="px-5 py-3 font-semibold">Invoice</th>
                      <th className="px-5 py-3 font-semibold hidden md:table-cell">Party</th>
                      <th className="px-5 py-3 font-semibold">Due date</th>
                      <th className="px-5 py-3 font-semibold text-right">Balance</th>
                      <th className="px-5 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {overdueInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-rose-50/50">
                        <td className="px-5 py-3 font-semibold text-slate-900">#{inv.invoice_number}</td>
                        <td className="px-5 py-3 text-slate-700 hidden md:table-cell">{inv.party_name}</td>
                        <td className="px-5 py-3 text-rose-600">{formatDate(inv.due_date)}</td>
                        <td className="px-5 py-3 text-right font-semibold text-rose-600">{formatMoney(inv.balance_due)}</td>
                        <td className="px-5 py-3 text-right">
                          <button onClick={() => openReminder(inv.party_id, inv.id)} className="text-xs font-semibold text-teal-700 hover:underline">
                            Remind
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Upcoming due dates */}
          {upcomingInvoices.length > 0 && (
            <Card>
              <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-amber-500" />
                <h2 className="font-semibold text-slate-900">Upcoming due dates</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                      <th className="px-5 py-3 font-semibold">Invoice</th>
                      <th className="px-5 py-3 font-semibold hidden md:table-cell">Party</th>
                      <th className="px-5 py-3 font-semibold">Due on</th>
                      <th className="px-5 py-3 font-semibold text-right">Balance</th>
                      <th className="px-5 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {upcomingInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-semibold text-slate-900">#{inv.invoice_number}</td>
                        <td className="px-5 py-3 text-slate-700 hidden md:table-cell">{inv.party_name}</td>
                        <td className="px-5 py-3 text-amber-700">{formatDate(inv.due_date)}</td>
                        <td className="px-5 py-3 text-right font-medium">{formatMoney(inv.balance_due)}</td>
                        <td className="px-5 py-3 text-right">
                          <button onClick={() => openReminder(inv.party_id, inv.id)} className="text-xs font-semibold text-teal-700 hover:underline">
                            Remind
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Reminder history */}
          <Card>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
              <Bell className="w-5 h-5 text-slate-500" />
              <h2 className="font-semibold text-slate-900">Reminder history</h2>
            </div>
            {reminders.length === 0 ? (
              <EmptyState icon={<Bell className="w-10 h-10" />} message="No collection reminders logged yet." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                      <th className="px-5 py-3 font-semibold">Date</th>
                      <th className="px-5 py-3 font-semibold">Party</th>
                      <th className="px-5 py-3 font-semibold hidden md:table-cell">Invoice</th>
                      <th className="px-5 py-3 font-semibold">Note</th>
                      <th className="px-5 py-3 font-semibold hidden lg:table-cell">Next follow-up</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {reminders.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 text-slate-700 whitespace-nowrap">{formatDate(r.reminder_date)}</td>
                        <td className="px-5 py-3 font-medium text-slate-900">{r.parties?.party_name ?? '—'}</td>
                        <td className="px-5 py-3 text-slate-600 hidden md:table-cell">
                          {r.invoice_id ? `#${invoices.find((i) => i.id === r.invoice_id)?.invoice_number ?? '—'}` : '—'}
                        </td>
                        <td className="px-5 py-3 text-slate-600 max-w-xs truncate">{r.note}</td>
                        <td className="px-5 py-3 text-slate-600 hidden lg:table-cell">{r.next_follow_up ? formatDate(r.next_follow_up) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Reminder modal */}
      <Modal open={modalOpen} title="Add collection reminder" onClose={() => setModalOpen(false)}>
        <form onSubmit={saveReminder} className="space-y-4">
          <ErrorNote message={modalError} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Party">
              <select required className={inputCls} value={reminderParty} onChange={(e) => setReminderParty(e.target.value)}>
                <option value="">Select party</option>
                {parties.map((p) => <option key={p.id} value={p.id}>{p.party_name}</option>)}
              </select>
            </Field>
            <Field label="Invoice (optional)">
              <select className={inputCls} value={reminderInvoice} onChange={(e) => setReminderInvoice(e.target.value)}>
                <option value="">No specific invoice</option>
                {invoices
                  .filter((i) => !reminderParty || i.party_id === reminderParty)
                  .filter((i) => !['paid', 'cancelled', 'draft'].includes(i.status))
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      #{i.invoice_number} · {formatMoney(i.balance_due)} due
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Reminder date">
              <input type="date" required className={inputCls} value={reminderDate} onChange={(e) => setReminderDate(e.target.value)} />
            </Field>
            <Field label="Next follow-up (optional)">
              <input type="date" className={inputCls} value={nextFollowUp} onChange={(e) => setNextFollowUp(e.target.value)} />
            </Field>
          </div>
          <Field label="Reminder note">
            <textarea required rows={3} className={inputCls} value={reminderNote} onChange={(e) => setReminderNote(e.target.value)} placeholder="e.g. Called party, promised payment by Friday" />
          </Field>
          <p className="text-xs text-slate-500">
            Reminders are logged internally. Message sending (WhatsApp/SMS) is not included — export the list to contact parties manually.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimary}>Save reminder</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
