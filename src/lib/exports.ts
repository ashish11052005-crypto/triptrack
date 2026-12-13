export interface ExportColumn<T> {
  header: string;
  value: (row: T) => string | number;
}

function download(content: BlobPart, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsv(v: string | number): string {
  const s = String(v);
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function exportCsv<T>(filename: string, columns: ExportColumn<T>[], rows: T[]) {
  const header = columns.map((c) => escapeCsv(c.header)).join(',');
  const lines = rows.map((r) => columns.map((c) => escapeCsv(c.value(r))).join(','));
  download([header, ...lines].join('\n'), filename, 'text/csv;charset=utf-8');
}

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Builds a SpreadsheetML 2003 workbook (opens natively in Excel, no library needed).
 */
export function exportExcel<T>(
  filename: string,
  sheetName: string,
  columns: ExportColumn<T>[],
  rows: T[]
) {
  const esc = xmlEscape;
  const headerCells = columns
    .map((c) => `<Cell><Data ss:Type="String">${esc(c.header)}</Data></Cell>`)
    .join('');
  const bodyRows = rows
    .map((r) => {
      const cells = columns
        .map((c) => {
          const v = c.value(r);
          const type = typeof v === 'number' ? 'Number' : 'String';
          return `<Cell><Data ss:Type="${type}">${esc(String(v))}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('');
  const xml =
    `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>` +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ` +
    `xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
    `<Worksheet ss:Name="${esc(sheetName)}"><Table>` +
    `<Row>${headerCells}</Row>${bodyRows}` +
    `</Table></Worksheet></Workbook>`;
  download(xml, filename, 'application/vnd.ms-excel');
}

export function printReport(title: string, sections: { heading: string; tableHtml: string }[]) {
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${xmlEscape(title)}</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; padding: 32px; color: #111827; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .meta { color: #6b7280; font-size: 12px; margin-bottom: 24px; }
    h2 { font-size: 15px; margin: 24px 0 8px; }
    table { border-collapse: collapse; width: 100%; font-size: 12px; }
    th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; }
    th { background: #f3f4f6; }
  </style></head><body>
  <h1>${xmlEscape(title)}</h1>
  <div class="meta">Generated ${new Date().toLocaleString()}</div>
  ${sections.map((s) => `<h2>${xmlEscape(s.heading)}</h2>${s.tableHtml}`).join('')}
  </body></html>`);
  win.document.close();
  win.focus();
  win.print();
}

export function tableHtml<T>(columns: ExportColumn<T>[], rows: T[]): string {
  const esc = xmlEscape;
  const head = columns.map((c) => `<th>${esc(c.header)}</th>`).join('');
  const body = rows
    .map(
      (r) =>
        '<tr>' +
        columns.map((c) => `<td>${esc(String(c.value(r)))}</td>`).join('') +
        '</tr>'
    )
    .join('');
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}
