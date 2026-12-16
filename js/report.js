// PDF report: save, print or email. jsPDF is bundled in /vendor so it works
// without a signal once the app has loaded.

let loading = null;
function loadLib() {
  if (window.jspdf?.jsPDF?.API?.autoTable) return Promise.resolve();
  if (loading) return loading;
  const add = (src) => new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => bad(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
  loading = add('vendor/jspdf.umd.min.js').then(() => add('vendor/jspdf.plugin.autotable.min.js'));
  return loading;
}

const fmt = (n) => Math.round(n).toLocaleString();

// The built-in PDF fonts can't draw ² or ≈, so swap them for plain text.
const clean = (v) => String(v ?? '').replace(/ft²/g, 'sq ft').replace(/²/g, '2').replace(/≈/g, '~').replace(/[′]/g, "'").replace(/[″]/g, '"');
const cleanRows = (rows) => rows.map((r) => r.map(clean));

// data: { job, r, zones, house: [[label, answer]], rooms: [[...]], windows: [[...]], label }
export async function buildPdf(data) {
  await loadLib();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const M = 40;
  const { job, r, zones } = data;

  doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  doc.text('Heating & Cooling Load Estimate', M, 50);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  const date = new Date().toLocaleDateString();
  doc.text([job.customer || '', job.address || '', `Job ${job.jobNumber || '-'} · ${date}`].map(clean), M, 70);

  // result box
  let y = 112;
  doc.setDrawColor(249, 115, 22); doc.setLineWidth(1.5);
  doc.roundedRect(M, y, W - 2 * M, 78, 6, 6);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(26);
  doc.text(`${r.tons.toFixed(2)} tons`, M + 16, y + 34);
  doc.setFontSize(12);
  doc.text(`Suggested size: ${r.suggestedTons?.tons ?? '—'} ton`, M + 16, y + 56);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.text([
    `Cooling ${fmt(r.total)} Btuh (${fmt(r.sensible)} heat + ${fmt(r.latent)} humidity)`,
    `Heating ${fmt(r.heating)} Btuh`,
    `${fmt(r.floorArea)} sq ft · ${Math.round(r.sqftPerTon)} sq ft per ton · ${r.cfm} CFM`
  ].map(clean), W / 2, y + 26);
  y += 96;

  const table = (head, body, opts = {}) => {
    doc.autoTable({ startY: y, head: [head.map(clean)], body: cleanRows(body), margin: { left: M, right: M },
      styles: { fontSize: 9, cellPadding: 4 }, headStyles: { fillColor: [30, 41, 59] }, ...opts });
    y = doc.lastAutoTable.finalY + 16;
  };
  const heading = (t) => {
    if (y > 700) { doc.addPage(); y = 50; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(t, M, y); y += 8;
  };

  if (zones.length) {
    heading('Zones');
    table(['Zone', 'sq ft', 'Tons', 'Suggested'], zones.map((z) => [z.name, fmt(z.floorArea), z.tons.toFixed(2), `${z.suggestedTons?.tons ?? '—'} ton`]));
  }
  heading('The house');
  table(['Question', 'Answer'], data.house);
  if (data.rooms.length) { heading('Rooms'); table(['Room', 'Zone', 'sq ft', 'Outside wall', 'Ceiling'], data.rooms); }
  if (data.windows.length) { heading('Windows'); table(['Room', 'Faces', 'Size', 'Qty', 'Glass'], data.windows); }
  heading('Cooling load');
  table(['Item', 'Heat', 'Humidity'], r.cool.map((l) => [`${l.group}: ${l.label}`, fmt(l.sensible), l.latent ? fmt(l.latent) : '']),
    { foot: [['Total', '', `${fmt(r.total)} Btuh`]], footStyles: { fillColor: [241, 245, 249], textColor: 20 } });
  heading('Heating load');
  table(['Item', 'Btuh', ''], r.heat.map((l) => [`${l.group}: ${l.label}`, fmt(l.sensible), '']),
    { foot: [['Total', '', `${fmt(r.heating)} Btuh`]], footStyles: { fillColor: [241, 245, 249], textColor: 20 } });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(100);
    doc.text(clean(data.label), M, 770);
    doc.text(`Page ${i} of ${pages}`, W - M, 770, { align: 'right' });
  }
  return doc;
}

export function fileName(job) {
  const base = [job.customer, job.jobNumber].filter(Boolean).join(' ').replace(/[^A-Za-z0-9 ._-]/g, '').trim();
  return `Load Calc ${base || 'job'}.pdf`;
}

export async function savePdf(data) {
  const doc = await buildPdf(data);
  doc.save(fileName(data.job));
}

export async function printPdf(data) {
  const doc = await buildPdf(data);
  doc.autoPrint();
  window.open(doc.output('bloburl'), '_blank');
}

// Email: Android's share sheet hands the PDF straight to Gmail or Outlook.
// Where sharing files isn't supported, download it and open a new email.
export async function emailPdf(data) {
  const doc = await buildPdf(data);
  const name = fileName(data.job);
  const file = new File([doc.output('blob')], name, { type: 'application/pdf' });
  const subject = `Load calculation – ${data.job.customer || ''} ${data.job.jobNumber ? '#' + data.job.jobNumber : ''}`.trim();
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: subject, text: subject }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  doc.save(name);
  location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent('The PDF was saved to Downloads. Attach it here.')}`;
  return 'downloaded';
}
