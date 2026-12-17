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
const clean = (v) => String(v ?? '').replace(/ft²/g, 'sq ft').replace(/²/g, '2').replace(/≈/g, '~').replace(/①/g, '1').replace(/[′]/g, "'").replace(/[″]/g, '"');
const cleanRows = (rows) => rows.map((r) => r.map(clean));

// data: { job, r, zones, house: [[label, answer]], rooms: [[...]], windows: [[...]], label }
async function imageData(src) {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
  } catch { return null; }
}

export async function buildPdf(data) {
  await loadLib();
  data.logo ??= await imageData('ars-logo.png');
  data.dandy ??= await imageData('dandy.png');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const M = 40;
  const { job, r, zones } = data;

  const NAVY = [0, 70, 127], RED = [226, 39, 38], SKY = [232, 241, 250], INK = [20, 32, 46];

  // Navy band with the logo on a white tile, red rule underneath.
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 86, 'F');
  doc.setFillColor(...RED); doc.rect(0, 86, W, 5, 'F');
  if (data.logo) {
    doc.setFillColor(255, 255, 255); doc.roundedRect(M - 6, 14, 106, 64, 6, 6, 'F');
    doc.addImage(data.logo, 'PNG', M, 18, 94, 58);
  }
  if (data.dandy) {
    // Dandy stands at the right end of the band, sized by his own proportions.
    const p = doc.getImageProperties(data.dandy);
    const h = 78, w = h * p.width / p.height;
    doc.addImage(data.dandy, 'PNG', W - M - w, 6, w, h);
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20);
  doc.text(clean(data.appName || 'Load Calculator'), M + 120, 42);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11);
  doc.text('Heating & cooling load estimate', M + 120, 62);
  doc.setTextColor(...INK);

  const date = new Date().toLocaleDateString();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text(clean(job.customer || 'Customer'), M, 116);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.text([job.address || '', `Job ${job.jobNumber || '-'} · ${date}${data.tech ? ' · ' + data.tech : ''}`].map(clean), M, 132);

  // Result box: navy panel, big white tonnage, red suggested-size tag.
  let y = 160;
  doc.setFillColor(...NAVY); doc.roundedRect(M, y, W - 2 * M, 84, 8, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(30);
  doc.text(`${r.tons.toFixed(2)} tons`, M + 18, y + 40);
  doc.setFillColor(...RED); doc.roundedRect(M + 16, y + 52, 150, 22, 11, 11, 'F');
  doc.setFontSize(11);
  doc.text(`Suggested: ${r.suggestedTons?.tons ?? '-'} ton`, M + 28, y + 67);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.text([
    `Cooling ${fmt(r.total)} Btuh (${fmt(r.sensible)} heat + ${fmt(r.latent)} humidity)`,
    `Heating ${fmt(r.heating)} Btuh`,
    `${fmt(r.floorArea)} sq ft · ${Math.round(r.sqftPerTon)} sq ft per ton · ${r.cfm} CFM`
  ].map(clean), W / 2, y + 28);
  doc.setTextColor(...INK);
  y += 104;

  if (data.warnings?.length) {
    const lines = data.warnings.flatMap((t) => doc.splitTextToSize('•  ' + clean(t), W - 2 * M - 24));
    const h = 22 + lines.length * 12;
    doc.setFillColor(255, 246, 232); doc.setDrawColor(226, 39, 38); doc.setLineWidth(1);
    doc.roundedRect(M, y - 6, W - 2 * M, h, 6, 6, 'FD');
    doc.setTextColor(138, 93, 0); doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    doc.text('Check before using this number', M + 12, y + 8);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.text(lines, M + 12, y + 22);
    doc.setTextColor(...INK);
    y += h + 12;
  }

  const table = (head, body, opts = {}) => {
    doc.autoTable({ startY: y, head: [head.map(clean)], body: cleanRows(body), margin: { left: M, right: M },
      styles: { fontSize: 9, cellPadding: 4, textColor: INK }, headStyles: { fillColor: NAVY, textColor: 255 },
      alternateRowStyles: { fillColor: SKY }, showFoot: 'lastPage', rowPageBreak: 'avoid', ...opts });
    y = doc.lastAutoTable.finalY + 16;
  };
  const heading = (t) => {
    if (y > 640) { doc.addPage(); y = 50; }      // don't leave a heading alone at the bottom
    doc.setFillColor(...RED); doc.rect(M, y - 10, 4, 13, 'F');
    doc.setTextColor(...NAVY); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(t, M + 10, y);
    doc.setTextColor(...INK); y += 8;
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
    { foot: [['Total', '', `${fmt(r.total)} Btuh`]], footStyles: { fillColor: [214, 228, 242], textColor: 20 } });
  heading('Heating load');
  table(['Item', 'Btuh', ''], r.heat.map((l) => [`${l.group}: ${l.label}`, fmt(l.sensible), '']),
    { foot: [['Total', '', `${fmt(r.heating)} Btuh`]], footStyles: { fillColor: [214, 228, 242], textColor: 20 } });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFillColor(...NAVY); doc.rect(0, 782, W, 10, 'F');
    doc.setFontSize(8); doc.setTextColor(100);
    doc.text(clean(data.label), M, 770);
    doc.text(`Page ${i} of ${pages}`, W - M, 770, { align: 'right' });
  }
  return doc;
}

export function fileName(job) {
  const base = [job.customer, job.jobNumber].filter(Boolean).join(' ').replace(/[^A-Za-z0-9 ._-]/g, '').trim();
  return `Load Calculator ${base || 'job'}.pdf`;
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
