import { Invoice, InvoiceLine } from '@/lib/types';
import { formatMoney, formatDate, num } from '@/lib/format';
import { billingLabel } from '@/lib/billing';

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function printInvoice(inv: Invoice, lines: InvoiceLine[], download = false) {
  const e = (v: string | number | null | undefined) => xmlEscape(String(v ?? ''));

  const lineRows = lines
    .map((l) => `
      <tr>
        <td>#${e(l.trip_number)}</td>
        <td>${e(l.origin)} → ${e(l.destination)}</td>
        <td>${e(l.scheduled_date ? formatDate(l.scheduled_date) : '')}</td>
        <td>${e(l.vehicle_number ?? '—')}</td>
        <td>${e(l.driver_name ?? '—')}</td>
        <td>${e(billingLabel(l.billing_type as never))}</td>
        <td style="text-align:right">${e(num(l.quantity))}</td>
        <td style="text-align:right">${e(formatMoney(l.rate))}</td>
        <td style="text-align:right">${e(formatMoney(l.line_total))}</td>
      </tr>`)
    .join('');

  const taxRows = inv.tax_mode === 'gst' ? `
    ${num(inv.cgst_amount) > 0 ? `<tr><td>CGST (${e(inv.cgst_rate)}%)</td><td style="text-align:right">${e(formatMoney(inv.cgst_amount))}</td></tr>` : ''}
    ${num(inv.sgst_amount) > 0 ? `<tr><td>SGST (${e(inv.sgst_rate)}%)</td><td style="text-align:right">${e(formatMoney(inv.sgst_amount))}</td></tr>` : ''}
    ${num(inv.igst_amount) > 0 ? `<tr><td>IGST (${e(inv.igst_rate)}%)</td><td style="text-align:right">${e(formatMoney(inv.igst_amount))}</td></tr>` : ''}
  ` : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Invoice #${e(inv.invoice_number)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: ui-sans-serif, system-ui, Arial, sans-serif; padding: 40px; color: #111827; font-size: 13px; max-width: 900px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 32px; }
    .company-name { font-size: 22px; font-weight: 700; color: #0f172a; margin: 0 0 4px; }
    .invoice-label { font-size: 24px; font-weight: 800; color: #14b8a6; text-align: right; margin: 0; }
    .invoice-meta { text-align: right; color: #6b7280; font-size: 12px; margin-top: 4px; }
    .address-row { display: flex; gap: 32px; margin-bottom: 24px; }
    .address-box { flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; }
    .address-box .label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8; margin-bottom: 4px; }
    .address-box .name { font-weight: 600; font-size: 14px; color: #0f172a; }
    .address-box .detail { color: #6b7280; font-size: 12px; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: #f1f5f9; color: #475569; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; padding: 8px 10px; text-align: left; border-bottom: 2px solid #e2e8f0; }
    td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; color: #374151; }
    tr:last-child td { border-bottom: none; }
    .totals { margin-left: auto; width: 280px; }
    .totals table { font-size: 13px; }
    .totals td { padding: 4px 8px; border: none; }
    .totals .grand { font-weight: 700; font-size: 15px; border-top: 2px solid #0f172a; color: #0f172a; }
    .balance { color: #dc2626; font-weight: 700; }
    .paid { color: #059669; }
    .badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .badge-issued { background: #e0f2fe; color: #0369a1; }
    .badge-paid { background: #d1fae5; color: #065f46; }
    .badge-partial { background: #fef3c7; color: #92400e; }
    .badge-other { background: #f1f5f9; color: #475569; }
    .footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #9ca3af; }
    @media print { body { padding: 20px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <p class="company-name">${e(inv.company_name)}</p>
      ${inv.company_address ? `<p style="color:#6b7280;margin:0;font-size:12px">${e(inv.company_address)}</p>` : ''}
      ${inv.company_phone ? `<p style="color:#6b7280;margin:0;font-size:12px">${e(inv.company_phone)}</p>` : ''}
      ${inv.company_email ? `<p style="color:#6b7280;margin:0;font-size:12px">${e(inv.company_email)}</p>` : ''}
      ${inv.company_gstin ? `<p style="color:#6b7280;margin:0;font-size:12px">GSTIN: ${e(inv.company_gstin)}</p>` : ''}
      ${inv.company_state ? `<p style="color:#6b7280;margin:0;font-size:12px">State: ${e(inv.company_state)} (${e(inv.company_state_code)})</p>` : ''}
    </div>
    <div>
      <p class="invoice-label">INVOICE</p>
      <p class="invoice-meta"># ${e(inv.invoice_number)}</p>
      <p class="invoice-meta">Date: ${e(formatDate(inv.invoice_date))}</p>
      ${inv.due_date ? `<p class="invoice-meta">Due: ${e(formatDate(inv.due_date))}</p>` : ''}
      <p class="invoice-meta"><span class="badge ${inv.status === 'paid' ? 'badge-paid' : inv.status === 'issued' ? 'badge-issued' : inv.status === 'partially_paid' ? 'badge-partial' : 'badge-other'}">${e(inv.status.replace(/_/g,' ').replace(/\b\w/g, c => c.toUpperCase()))}</span></p>
    </div>
  </div>

  <div class="address-row">
    <div class="address-box">
      <div class="label">From</div>
      <div class="name">${e(inv.company_name)}</div>
    </div>
    <div class="address-box">
      <div class="label">Bill To</div>
      <div class="name">${e(inv.party_name)}</div>
      ${inv.party_address ? `<div class="detail">${e(inv.party_address)}</div>` : ''}
      ${inv.party_gstin ? `<div class="detail">GSTIN: ${e(inv.party_gstin)}</div>` : ''}
      ${inv.party_state ? `<div class="detail">State: ${e(inv.party_state)} (${e(inv.party_state_code)})</div>` : ''}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Trip #</th>
        <th>Route</th>
        <th>Date</th>
        <th>Vehicle</th>
        <th>Driver</th>
        <th>Billing</th>
        <th style="text-align:right">Qty</th>
        <th style="text-align:right">Rate</th>
        <th style="text-align:right">Amount</th>
      </tr>
    </thead>
    <tbody>${lineRows}</tbody>
  </table>

  <div class="totals">
    <table>
      <tr><td>Subtotal</td><td style="text-align:right">${e(formatMoney(inv.subtotal))}</td></tr>
      ${num(inv.additional_charges) > 0 ? `<tr><td>Additional charges</td><td style="text-align:right">${e(formatMoney(inv.additional_charges))}</td></tr>` : ''}
      ${num(inv.discount) > 0 ? `<tr><td>Discount</td><td style="text-align:right">−${e(formatMoney(inv.discount))}</td></tr>` : ''}
      <tr><td>Taxable amount</td><td style="text-align:right">${e(formatMoney(inv.taxable_amount))}</td></tr>
      ${taxRows}
      <tr class="grand"><td>Grand Total</td><td style="text-align:right">${e(formatMoney(inv.grand_total))}</td></tr>
      <tr><td class="paid">Amount Paid</td><td style="text-align:right" class="paid">${e(formatMoney(inv.amount_paid))}</td></tr>
      <tr><td class="balance">Balance Due</td><td style="text-align:right" class="balance">${e(formatMoney(inv.balance_due))}</td></tr>
    </table>
  </div>

  ${inv.payment_terms ? `<p style="margin-top:24px;font-size:12px;color:#6b7280"><b>Payment terms:</b> ${e(inv.payment_terms)}</p>` : ''}
  ${inv.notes ? `<p style="font-size:12px;color:#6b7280;font-style:italic">${e(inv.notes)}</p>` : ''}

  <div class="footer">
    Generated by TripTrack · ${new Date().toLocaleString()}
  </div>
</body>
</html>`;

  if (download) {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `invoice-${inv.invoice_number}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const win = window.open('', '_blank');
  if (!win) return;
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 500);
}
