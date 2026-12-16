// Documentos de salida del diagrama de contexto (SRS, figura 4) que se generan con
// los datos reales del expediente y se guardan en Clio: citaciones, oficio de
// remisión, copia del expediente y constancia de horas de práctica.
// Formato sobrio para imprimir en blanco y negro (Times New Roman 12).
const { Document, Packer, Paragraph, TextRun, AlignmentType, BorderStyle, Table, TableRow, TableCell, WidthType } = require('docx');

const F = 'Times New Roman';
const CLINICA = 'Clínica Jurídica LegalLink';
const t = (text, o = {}) => new TextRun({ text: String(text ?? ''), font: F, size: 24, ...o });
const P = (runs, o = {}) => new Paragraph({ alignment: o.align || AlignmentType.JUSTIFIED, spacing: { after: o.after ?? 160, line: 300 }, children: (Array.isArray(runs) ? runs : [runs]).map((r) => (typeof r === 'string' ? t(r) : r)) });
const B = (s) => t(s, { bold: true });
const fechaLarga = (d) => new Date(d).toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Caracas' });
const horaDe = (d) => new Date(d).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Caracas' });
const hoyLargo = () => new Date().toLocaleDateString('es-VE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Caracas' });

function encabezado(titulo, numero) {
  return [
    P([B(CLINICA)], { align: AlignmentType.CENTER, after: 0 }),
    P('Caracas, Distrito Capital, Venezuela', { align: AlignmentType.CENTER, after: 0 }),
    new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: '000000', space: 4 } }, spacing: { after: 240 }, children: [] }),
    P([B(titulo)], { align: AlignmentType.CENTER, after: 80 }),
    ...(numero ? [P([B(`Expediente N.° ${numero}`)], { align: AlignmentType.CENTER, after: 240 })] : []),
  ];
}
function firmas(pares) {
  const w = 4680, sinBorde = { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } };
  const celda = ([cargo, nombre]) => new TableCell({ width: { size: w, type: WidthType.DXA }, borders: sinBorde, children: [
    new Paragraph({ spacing: { before: 600 }, alignment: AlignmentType.CENTER, children: [t('______________________________')] }),
    new Paragraph({ alignment: AlignmentType.CENTER, children: [B(nombre || '')] }),
    new Paragraph({ alignment: AlignmentType.CENTER, children: [t(cargo)] })] });
  return new Table({ width: { size: 9360, type: WidthType.DXA }, columnWidths: [w, w], rows: [new TableRow({ children: pares.map(celda) })] });
}
const doc = (children) => Packer.toBuffer(new Document({ styles: { default: { document: { run: { font: F, size: 24, color: '000000' } } } }, sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1300, bottom: 1300, left: 1440, right: 1440 } } }, children }] }));
const persona = (p) => `${p.nombre || p.name}${p.cedula ? `, titular de la cédula de identidad N.° ${p.cedula}` : ''}`;

// Citación a audiencia de conciliación o a entrevista inicial (una por destinatario)
function citacion({ tipo, caso, evento, destinatario, rolDestinatario }) {
  const audiencia = tipo === 'audiencia';
  return doc([
    ...encabezado(audiencia ? 'CITACIÓN A AUDIENCIA DE CONCILIACIÓN' : 'CITACIÓN A ENTREVISTA INICIAL', caso.numero),
    P([t('Ciudadano(a): '), B(persona(destinatario)), t(` (${rolDestinatario}).`)]),
    P(audiencia
      ? ['Por medio de la presente se le cita a comparecer a la ', B('audiencia de conciliación'), ' relacionada con el asunto: ', t(caso.descripcion), '.']
      : ['Por medio de la presente se le cita a la ', B('entrevista inicial'), ' de su solicitud de asesoría jurídica: ', t(caso.descripcion), '.']),
    P([B('Fecha: '), t(fechaLarga(evento.start_at))], { after: 40 }),
    P([B('Hora: '), t(horaDe(evento.start_at))], { after: 40 }),
    P([B('Lugar: '), t(evento.location || caso.sede || CLINICA)]),
    ...(audiencia ? [P([B('Partes: '), t(`${caso.solicitante?.nombre || ''} (solicitante) y ${(caso.contrapartes || []).map((c) => c.name).join(', ')} (parte convocada).`)])] : []),
    P(audiencia
      ? 'Debe presentarse con su cédula de identidad y los documentos que sustenten su posición. Se le agradece confirmar su asistencia a la clínica. La conciliación es voluntaria y busca un acuerdo entre las partes.'
      : 'Debe presentarse con su cédula de identidad, la certificación de ingresos y los documentos relacionados con su caso.'),
    P(`Caracas, ${hoyLargo()}.`),
    firmas([[audiencia ? 'Estudiante conciliador' : 'Estudiante asesor', caso.estudiante?.name], ['Profesor asesor', caso.profesor?.name]]),
  ]);
}

// Oficio dirigido a la institución que recibe el caso
function oficioRemision({ caso, institucion, motivo }) {
  return doc([
    ...encabezado('OFICIO DE REMISIÓN', caso.numero),
    P('Ciudadano(a) Director(a)', { after: 0 }),
    P([B(institucion)], { after: 40 }),
    P('Su despacho.'),
    P(['Por medio del presente, la ', t(CLINICA), ' remite a su consideración el caso del ciudadano(a) ', B(persona(caso.solicitante || {})), ', quien solicitó atención sobre: ', t(caso.descripcion), '.']),
    P([B('Motivo de la remisión: '), t(motivo)]),
    P('Se anexa copia del expediente del caso. Se agradece acusar recibo de la presente remisión.'),
    P(`Caracas, ${hoyLargo()}.`),
    firmas([['Estudiante responsable', caso.estudiante?.name], ['Profesor asesor', caso.profesor?.name]]),
  ]);
}

// Copia del expediente: resumen completo para la institución de remisión o para archivo
function copiaExpediente({ caso }) {
  const s = caso.solicitante || {};
  const li = (txt) => P(`•  ${txt}`, { after: 60 });
  const sec = (titulo) => P([B(titulo)], { after: 80 });
  return doc([
    ...encabezado('COPIA DEL EXPEDIENTE', caso.numero),
    sec('1. Datos del expediente'),
    li(`Servicio: ${caso.area} · Materia: ${caso.materia || '—'} · Sede: ${caso.sede || '—'}`),
    li(`Estado: ${caso.estado === 'Open' ? 'Abierto' : 'Cerrado'} · Fase: ${caso.fases[caso.faseActual] || '—'}`),
    li(`Apertura: ${caso.apertura}${caso.cierre ? ` · Cierre: ${caso.cierre}` : ''}${caso.resultado ? ` · Resultado: ${caso.resultado}` : ''}`),
    li(`Profesor asesor: ${caso.profesor?.name || '—'} · Estudiante responsable: ${caso.estudiante?.name || '—'}`),
    P([B('Descripción: '), t(caso.descripcion)]),
    sec('2. Solicitante'),
    li(`${s.nombre || '—'} · Cédula ${s.cedula || '—'} · Tel. ${s.telefono || '—'} · ${s.correo || 'sin correo'}`),
    li(`Dirección: ${[s.direccion, s.ciudad, s.estado].filter(Boolean).join(', ') || '—'} · Nivel de ingresos: ${s.ingresos || '—'}`),
    ...(caso.contrapartes?.length ? [sec('3. Parte convocada'), ...caso.contrapartes.map((c) => li(c.name))] : []),
    sec('4. Actividades'),
    ...(caso.actividades.length ? caso.actividades.map((a) => li(`${a.name} · fecha límite ${a.due_at || '—'} · ${a.status === 'complete' ? 'hecha' : 'pendiente'} · ${a.assignee?.name || ''}`)) : [li('Sin actividades.')]),
    sec('5. Audiencias y citas'),
    ...(caso.audiencias.length ? caso.audiencias.map((e) => li(`${e.summary} · ${fechaLarga(e.start_at)} ${horaDe(e.start_at)} · ${e.location || ''}`)) : [li('Sin eventos.')]),
    sec('6. Notas y análisis'),
    ...(caso.notas.length ? caso.notas.flatMap((n) => [P([B(n.subject), t(` (${n.author?.name || ''}, ${n.created_at.slice(0, 10)})`)], { after: 40 }), P(n.detail, { after: 120 })]) : [li('Sin notas.')]),
    sec('7. Documentos del expediente'),
    ...(caso.documentos.length ? caso.documentos.map((d) => li(`${d.name} (versión ${d.latest_document_version?.version_number || 1})`)) : [li('Sin documentos.')]),
    P(`Copia emitida en Caracas, ${hoyLargo()}, a partir de los registros de Clio Manage.`),
  ]);
}

// Constancia de práctica para la Universidad (Escuela de Derecho)
function constanciaPractica({ estudiante, profesorNombre, desde, hasta, horas, casos, actividades }) {
  return doc([
    ...encabezado('CONSTANCIA DE HORAS DE PRÁCTICA', null),
    P(['Quien suscribe, profesor asesor de la ', t(CLINICA), ', hace constar que el(la) estudiante ', B(estudiante), ` realizó su práctica jurídica en esta clínica durante el período comprendido entre el ${desde.split('-').reverse().join('/')} y el ${hasta.split('-').reverse().join('/')}, con un total de `, B(`${horas} horas`), ' de práctica.']),
    P([B(`Expedientes atendidos: ${casos.length}`)], { after: 80 }),
    ...casos.map((c) => P(`•  ${c.numero} · ${c.area} · ${c.materia || ''} · ${c.estado === 'Open' ? 'en curso' : `cerrado (${c.resultado || 'sin resultado'})`}`, { after: 60 })),
    P([B(`Actividades completadas: ${actividades}`)]),
    P(`Constancia que se expide a solicitud de la Escuela de Derecho, en Caracas, ${hoyLargo()}.`),
    firmas([['Profesor asesor', profesorNombre], ['Coordinación de la clínica', '']]),
  ]);
}

module.exports = { citacion, oficioRemision, copiaExpediente, constanciaPractica };
