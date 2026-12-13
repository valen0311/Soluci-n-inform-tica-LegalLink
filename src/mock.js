// Modo de desarrollo (CLIO_MOCK=1): imita las respuestas de Clio con datos
// de ejemplo en memoria, para poder diseñar las pantallas sin credenciales.
// En la demo real se usa Clio, no este archivo.
const C = require('./config');

const U = {
  valentina: { id: 359826998, name: 'Valentina Izquierdo', subscription_type: 'Attorney', roles: ['admin'] },
  diego: { id: 359827703, name: 'Diego Prieto', subscription_type: 'NonAttorney', roles: [] },
  adriangel: { id: 359827718, name: 'Adriangel Chaparro', subscription_type: 'Attorney', roles: [] },
};
const STAGES = {
  [C.AREAS.asesoria]: ['1. Recepción y elegibilidad', '2. Entrevista inicial', '3. Investigación y análisis', '4. Redacción', '5. Revisión del profesor', '6. Entrega y cierre'].map((n, i) => ({ id: 2521463 + i * 15, name: n, order: i })),
  [C.AREAS.conciliacion]: ['1. Recepción y verificación', '2. Programación y notificación', '3. Audiencia de conciliación', '4. Redacción del acta', '5. Revisión del profesor', '6. Archivo y cierre'].map((n, i) => ({ id: 2521568 + i * 15, name: n, order: i })),
};
const area = (id) => ({ id, name: id === C.AREAS.asesoria ? 'Asesoría' : 'Conciliación' });
const cfv = (materia, sede, resultado = null) => [
  { id: 'p1', value: materia, field_name: 'Materia', custom_field: { id: C.CAMPOS.materia } },
  { id: 'p2', value: sede, field_name: 'Sede', custom_field: { id: C.CAMPOS.sede } },
  { id: 'p3', value: resultado, field_name: 'Resultado del caso', custom_field: { id: C.CAMPOS.resultado } },
];
let seq = 5000;
const db = {
  matters: [
    { id: 1827740288, display_number: 'CJ-2026-00001', status: 'Open', open_date: '2026-12-07', close_date: null, description: 'Conciliación por arrendamiento: devolución del depósito de garantía y reparaciones de la vivienda (Rojas / Méndez)', client: { id: 1, name: 'María Rojas' }, practice_area: area(C.AREAS.conciliacion), matter_stage: STAGES[C.AREAS.conciliacion][1], responsible_attorney: U.adriangel, responsible_staff: U.diego, custom_field_values: cfv(12023738, 12023783) },
    { id: 1827740303, display_number: 'CJ-2026-00002', status: 'Open', open_date: '2026-12-03', close_date: null, description: 'Asesoría en obligación de manutención de dos hijos menores', client: { id: 2, name: 'Ana Gutiérrez' }, practice_area: area(C.AREAS.asesoria), matter_stage: STAGES[C.AREAS.asesoria][4], responsible_attorney: U.adriangel, responsible_staff: U.diego, custom_field_values: cfv(12023708, 12023783) },
    { id: 1827740318, display_number: 'CJ-2026-00003', status: 'Closed', open_date: '2026-11-18', close_date: '2026-12-04', description: 'Asesoría sobre título de propiedad de vivienda heredada', client: { id: 3, name: 'Luis Herrera' }, practice_area: area(C.AREAS.asesoria), matter_stage: STAGES[C.AREAS.asesoria][5], responsible_attorney: U.adriangel, responsible_staff: U.diego, custom_field_values: cfv(12023693, 12023783, 12023588) },
  ],
  tasks: [
    { id: 1, matter: { id: 1827740303 }, name: 'Entrevista inicial con la solicitante', due_at: '2026-12-04', status: 'complete', assignee: U.diego },
    { id: 2, matter: { id: 1827740303 }, name: 'Investigar normativa sobre obligación de manutención', due_at: '2026-12-15', status: 'pending', assignee: U.diego },
    { id: 3, matter: { id: 1827740288 }, name: 'Notificar a la contraparte', due_at: '2026-12-11', status: 'pending', assignee: U.diego },
  ],
  notes: [{ id: 1, matter: { id: 1827740303 }, subject: 'Análisis con Abu · LOPNNA', detail: 'La obligación de manutención corresponde a ambos progenitores (LOPNNA, arts. 365 y ss.).', created_at: '2026-12-10T15:00:00-04:00', author: U.diego }],
  documents: [{ id: 22214798858, matter: { id: 1827740288 }, name: 'Borrador Acta de Conciliación CJ-2026-00001.docx', updated_at: '2026-12-12T21:32:39-04:00', latest_document_version: { version_number: 1 } },
    { id: 22214798999, matter: { id: 1827740303 }, name: 'Borrador asesoría manutención.docx', updated_at: '2026-12-11T10:00:00-04:00', latest_document_version: { version_number: 2 } }],
  calendar_entries: [{ id: 1, matter: { id: 1827740288 }, summary: 'Audiencia de conciliación · CJ-2026-00001', start_at: '2026-12-18T10:00:00-04:00', end_at: '2026-12-18T11:00:00-04:00', location: 'Sala de conciliación · Sede Caracas' }],
};
const byMatter = (list, q) => list.filter((x) => String(x.matter.id) === String(q.matter_id));

async function call(sess, method, path, { query = {}, body } = {}) {
  const me = sess.mockUser || U.diego;
  const [res, id, sub] = path.split('/');
  if (path === 'users/who_am_i') return me;
  if (res === 'users') return Object.values(U);
  if (res === 'groups') return me.id === U.adriangel.id ? [{ name: 'Profesores' }] : me.id === U.diego.id ? [{ name: 'Estudiantes' }] : [];
  if (res === 'matter_stages') return STAGES[query.practice_area_id];
  if (res === 'contacts' && method === 'POST') return { id: ++seq, name: `${body.first_name} ${body.last_name}` };
  if (res === 'matters') {
    if (method === 'POST') {
      const m = { id: ++seq, display_number: `CJ-2026-${String(db.matters.length + 1).padStart(5, '0')}`, status: 'Open', open_date: body.open_date, close_date: null, description: body.description, client: { id: body.client.id, name: 'Nuevo solicitante' }, practice_area: area(body.practice_area.id), matter_stage: STAGES[body.practice_area.id][0], responsible_attorney: U.adriangel, responsible_staff: me, custom_field_values: cfv(body.custom_field_values[0].value, body.custom_field_values[1].value) };
      db.matters.push(m); return m;
    }
    if (id) {
      const m = db.matters.find((x) => String(x.id) === id);
      if (method === 'PATCH') {
        if (body.matter_stage) m.matter_stage = Object.values(STAGES).flat().find((s) => s.id === body.matter_stage.id);
        if (body.status) { m.status = body.status; m.close_date = body.close_date; }
        if (body.responsible_staff) m.responsible_staff = Object.values(U).find((u) => u.id === body.responsible_staff.id);
        for (const v of body.custom_field_values || []) { const f = m.custom_field_values.find((x) => x.custom_field.id === v.custom_field?.id || x.id === v.id); if (f) f.value = v.value; }
      }
      return m;
    }
    return db.matters.filter((m) => !query.status || query.status === m.status.toLowerCase());
  }
  for (const k of ['tasks', 'notes', 'documents', 'calendar_entries']) {
    if (res !== k) continue;
    if (method === 'GET') return byMatter(db[k], query);
    if (method === 'POST') { const x = { id: ++seq, created_at: new Date().toISOString(), author: me, status: 'pending', ...body }; if (body.calendar_entry_event_associations) x.matter = { id: body.matter.id }; db[k].push(x); return x; }
    if (method === 'PATCH') { const x = db[k].find((t) => String(t.id) === id); Object.assign(x, body); return x; }
  }
  return null;
}
async function uploadDocument(sess, { matterId, documentId, name }) {
  if (documentId) { const d = db.documents.find((x) => String(x.id) === String(documentId)); d.latest_document_version.version_number++; d.updated_at = new Date().toISOString(); return d; }
  const d = { id: ++seq, matter: { id: Number(matterId) }, name, updated_at: new Date().toISOString(), latest_document_version: { version_number: 1 } };
  db.documents.push(d); return d;
}
module.exports = { call, uploadDocument, downloadUrl: async () => null, users: U };
