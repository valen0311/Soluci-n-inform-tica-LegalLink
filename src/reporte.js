// Reporte de indicadores en PDF (para entregar a la universidad). Blanco y negro, como los demás documentos.
const PDFDocument = require('pdfkit');

const fecha = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
const hoyVE = () => new Date().toLocaleDateString('es-VE', { timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', year: 'numeric' });
const num = (v) => (v === null || v === undefined ? '—' : String(v).replace('.', ','));

function reporteIndicadores(k, { emitidoPor }) {
  const doc = new PDFDocument({ size: 'LETTER', layout: 'landscape', margins: { top: 48, bottom: 48, left: 54, right: 54 }, bufferPages: true, info: { Title: 'Informe de indicadores · LegalLink', Author: 'LegalLink · Clínica Jurídica' } });
  const W = doc.page.width - 108, X = 54;
  const F = 'Times-Roman', FB = 'Times-Bold';

  // Encabezado
  doc.font(FB).fontSize(16).text('CLÍNICA JURÍDICA · LEGALLINK', X, 48, { width: W, align: 'center' });
  doc.font(F).fontSize(13).text('Informe de indicadores de atención', { width: W, align: 'center' });
  doc.moveDown(0.3).fontSize(10.5).text(`Período: ${fecha(k.desde)} al ${fecha(k.hasta)}  ·  Emitido el ${hoyVE()} por ${emitidoPor}  ·  Fuente: Clio Manage`, { width: W, align: 'center' });
  doc.moveTo(X, doc.y + 8).lineTo(X + W, doc.y + 8).lineWidth(0.8).stroke();
  doc.y += 18;

  // Resumen
  const kpis = [['Días promedio de atención', num(k.promedioGeneral)], ['Expedientes cerrados en el período', k.cerrados], ['Expedientes abiertos hoy', k.abiertos], ['Esperando revisión del profesor', k.enRevision]];
  const kw = W / 4, ky = doc.y;
  kpis.forEach(([t, v], i) => {
    doc.rect(X + i * kw + 4, ky, kw - 8, 52).lineWidth(0.6).stroke();
    doc.font(FB).fontSize(20).text(String(v), X + i * kw + 4, ky + 7, { width: kw - 8, align: 'center' });
    doc.font(F).fontSize(9.5).text(t, X + i * kw + 4, ky + 33, { width: kw - 8, align: 'center' });
  });
  doc.y = ky + 66;

  // Tabla genérica con encabezado repetido al cambiar de página
  const tabla = (titulo, cols, filas) => {
    if (doc.y > doc.page.height - 140) doc.addPage();
    doc.font(FB).fontSize(12).text(titulo, X, doc.y);
    doc.y += 4;
    const fila = (celdas, negrita) => {
      const h = Math.max(...celdas.map((c, i) => doc.font(negrita ? FB : F).fontSize(9.5).heightOfString(String(c ?? '—'), { width: cols[i].w - 8 }))) + 8;
      if (doc.y + h > doc.page.height - 48) { doc.addPage(); if (!negrita) fila(cols.map((c) => c.t), true); }
      const y = doc.y; let x = X;
      celdas.forEach((c, i) => {
        doc.rect(x, y, cols[i].w, h).lineWidth(0.5).stroke();
        doc.font(negrita ? FB : F).fontSize(9.5).text(String(c ?? '—'), x + 4, y + 4, { width: cols[i].w - 8, align: cols[i].a || 'left' });
        x += cols[i].w;
      });
      doc.y = y + h;
    };
    fila(cols.map((c) => c.t), true);
    if (!filas.length) fila([`Sin expedientes cerrados en el período`, ...cols.slice(1).map(() => '')]);
    filas.forEach((f) => fila(f));
    doc.y += 14;
  };

  const tercio = (W - 24) / 3;
  const grupo = (titulo, lista, x) => {
    const y0 = doc.y; doc.x = x;
    doc.font(FB).fontSize(12).text(titulo, x, y0, { width: tercio });
    let y = doc.y + 4;
    const filas = [[titulo.startsWith('Resultados') ? 'Resultado' : 'Nombre', titulo.startsWith('Resultados') ? 'Casos' : 'Días prom. · casos'], ...lista.map((g) => [g.nombre, g.promedio !== undefined ? `${num(g.promedio)} · ${g.casos}` : g.casos])];
    if (lista.length === 0) filas.push(['Sin datos', '—']);
    filas.forEach((f, i) => {
      const h = Math.max(doc.font(i ? F : FB).fontSize(9.5).heightOfString(String(f[0]), { width: tercio * 0.62 - 8 }), 11) + 8;
      doc.rect(x, y, tercio * 0.62, h).lineWidth(0.5).stroke().rect(x + tercio * 0.62, y, tercio * 0.38, h).stroke();
      doc.font(i ? F : FB).fontSize(9.5).text(String(f[0]), x + 4, y + 4, { width: tercio * 0.62 - 8 });
      doc.text(String(f[1]), x + tercio * 0.62 + 4, y + 4, { width: tercio * 0.38 - 8, align: 'center' });
      y += h;
    });
    return y;
  };
  const yA = doc.y;
  const fin = Math.max(grupo('Por área legal', k.porArea, X), (doc.y = yA, grupo('Por profesor asesor', k.porProfesor, X + tercio + 12)), (doc.y = yA, grupo('Resultados', k.porResultado, X + 2 * (tercio + 12))));
  doc.x = X; doc.y = fin + 18;

  tabla('Expedientes cerrados en el período', [
    { t: 'Expediente', w: 86 }, { t: 'Solicitante', w: 120 }, { t: 'Área', w: 80 }, { t: 'Profesor asesor', w: 118 },
    { t: 'Apertura', w: 66, a: 'center' }, { t: 'Cierre', w: 66, a: 'center' }, { t: 'Días', w: 40, a: 'center' }, { t: 'Resultado', w: W - 576 }],
  k.lista.map((c) => [c.numero, c.solicitante, c.area, c.profesor, fecha(c.apertura), fecha(c.cierre), c.dias, c.resultado]));

  doc.font(F).fontSize(9).text('Días de atención: días transcurridos desde la apertura hasta el cierre del expediente. Datos tomados de Clio Manage al momento de emitir el informe.', X, doc.y, { width: W });
  // Numeración de páginas
  const r = doc.bufferedPageRange();
  for (let i = 0; i < r.count; i++) { doc.switchToPage(i); doc.page.margins.bottom = 0; doc.font(F).fontSize(8.5).text(`LegalLink · Informe de indicadores · página ${i + 1} de ${r.count}`, X, doc.page.height - 36, { width: W, align: 'center', lineBreak: false }); }
  return doc;
}
module.exports = { reporteIndicadores };
