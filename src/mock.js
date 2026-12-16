// Modo de desarrollo (npm run dev): imita las respuestas de Clio con datos de
// ejemplo en memoria, para diseñar y probar las pantallas sin credenciales.
// En la demo real se usa Clio, no este archivo.
const C = require('./config');

const U = {
  valentina: { id: 359826998, name: 'Valentina Izquierdo', subscription_type: 'Attorney', roles: ['admin'], enabled: true },
  diego: { id: 359827703, name: 'Diego Prieto', subscription_type: 'NonAttorney', roles: [], enabled: true },
  adriangel: { id: 359827718, name: 'Adriangel Chaparro', subscription_type: 'Attorney', roles: [], enabled: true },
};
const GRUPOS = { [U.adriangel.id]: ['Profesores'], [U.diego.id]: ['Estudiantes'], [U.valentina.id]: [] };
// Segunda profesora solo para pruebas automáticas (MOCK_PROF2=1): comprueba que cada profesor revise solo lo suyo
if (process.env.MOCK_PROF2) { U.marta = { id: 359827799, name: 'Marta Rangel', subscription_type: 'Attorney', roles: [], enabled: true }; GRUPOS[U.marta.id] = ['Profesores']; }
const STAGES = {
  [C.AREAS.asesoria]: ['1. Recepción y elegibilidad', '2. Entrevista inicial', '3. Investigación y análisis', '4. Redacción', '5. Revisión del profesor', '6. Entrega y cierre'].map((n, i) => ({ id: 2521463 + i * 15, name: n, order: i })),
  [C.AREAS.conciliacion]: ['1. Recepción y verificación', '2. Programación y notificación', '3. Audiencia de conciliación', '4. Redacción del acta', '5. Revisión del profesor', '6. Archivo y cierre'].map((n, i) => ({ id: 2521568 + i * 15, name: n, order: i })),
};
const area = (id) => ({ id, name: id === C.AREAS.asesoria ? 'Asesoría' : 'Conciliación' });
let seq = 5000;
const cf = (campo, value) => ({ id: `cf-${++seq}`, value, custom_field: { id: campo } });
const persona = (id, first, last, ced, ing, tel, mail) => ({ id, name: `${first} ${last}`, first_name: first, last_name: last, type: 'Person', date_of_birth: null, created_at: '2026-12-01T10:00:00-04:00',
  email_addresses: mail ? [{ name: 'Home', address: mail }] : [], phone_numbers: tel ? [{ name: 'Mobile', number: tel }] : [], addresses: [{ name: 'Home', street: 'La Vega', city: 'Caracas', province: 'Distrito Capital', country: 'Venezuela' }],
  custom_field_values: [cf(C.CAMPOS.cedula, ced), ...(ing ? [cf(C.CAMPOS.ingresos, ing)] : [])] });
const db = {
  contacts: [
    persona(2467886633, 'María', 'Rojas', 'V-18456321', 12023558, '+58 412 555 0101', 'maria.rojas.demo@example.com'),
    persona(2467886648, 'Pedro', 'Méndez', 'V-9874112', null, '+58 414 555 0202'),
    persona(2467886663, 'Ana', 'Gutiérrez', 'V-15222333', 12023543, '+58 416 555 0303'),
    persona(2467886678, 'Luis', 'Herrera', 'V-11444555', 12023543, '+58 424 555 0404'),
  ],
  matters: [],
  relationships: [{ id: 761381603, description: 'Contraparte', matter: { id: 1827740288 }, contact: { id: 2467886648, name: 'Pedro Méndez' } }],
  tasks: [], notes: [], documents: [], versions: {}, calendar_entries: [],
  templates: Object.values(C.PLANTILLAS).map((f, i) => ({ id: 9716078 + i, filename: f })),
};
const mat = (id, num, st, open, close, desc, client, a, stage, res, materia) => ({ id, display_number: num, status: st, open_date: open, close_date: close, description: desc, client: { id: client.id, name: client.name }, practice_area: area(a), matter_stage: STAGES[a][stage], responsible_attorney: { id: U.adriangel.id, name: U.adriangel.name }, responsible_staff: { id: U.diego.id, name: U.diego.name },
  custom_field_values: [cf(C.CAMPOS.materia, materia), cf(C.CAMPOS.sede, 12023783), ...(res ? [cf(C.CAMPOS.resultado, res)] : [])] });
db.matters.push(
  mat(1827740288, 'CJ-2026-00001', 'Open', '2026-12-07', null, 'Conciliación por arrendamiento: devolución del depósito de garantía y reparaciones de la vivienda (Rojas / Méndez)', db.contacts[0], C.AREAS.conciliacion, 1, null, 12023738),
  mat(1827740303, 'CJ-2026-00002', 'Open', '2026-12-03', null, 'Asesoría en fijación de obligación de manutención de dos hijos menores', db.contacts[2], C.AREAS.asesoria, 2, null, 12023708),
  mat(1827740318, 'CJ-2026-00003', 'Closed', '2026-11-18', '2026-12-04', 'Asesoría sobre título de propiedad de vivienda heredada', db.contacts[3], C.AREAS.asesoria, 5, 12023588, 12023693),
);
const T = (id, m, name, due, st, desc = '') => ({ id, matter: { id: m.id, display_number: m.display_number }, name, description: desc, priority: 'normal', due_at: due, status: st, completed_at: st === 'complete' ? due + 'T12:00:00-04:00' : null, assignee: { id: U.diego.id, name: U.diego.name } });
db.tasks.push(T(1, db.matters[0], 'Verificar solicitud y recaudos de la solicitante', '2026-12-08', 'complete'), T(2, db.matters[0], 'Notificar a la contraparte', '2026-12-11', 'pending'),
  T(3, db.matters[1], 'Entrevista inicial con la solicitante', '2026-12-04', 'complete'), T(4, db.matters[1], 'Investigar normativa sobre obligación de manutención', '2026-12-20', 'pending'));
db.notes.push({ id: 1, matter: { id: 1827740303 }, subject: 'Entrevista inicial', detail: 'La solicitante tiene dos hijos de 6 y 9 años; el padre no aporta manutención desde marzo.', created_at: '2026-12-04T15:00:00-04:00', author: { name: U.diego.name } });
db.documents.push({ id: 22214798858, matter: { id: 1827740288 }, name: 'Recaudos y cédula - María Rojas.pdf', created_at: '2026-12-07T10:00:00-04:00', updated_at: '2026-12-07T10:00:00-04:00', latest_document_version: { version_number: 1 } });
db.versions[22214798858] = [{ id: 1, version_number: 1, created_at: '2026-12-07T10:00:00-04:00', creator: { name: U.diego.name }, size: 182000 }];
db.calendar_entries.push({ id: 1, matter: { id: 1827740288, display_number: 'CJ-2026-00001' }, summary: 'Audiencia de conciliación · CJ-2026-00001', description: '', start_at: '2026-12-18T10:00:00-04:00', end_at: '2026-12-18T11:00:00-04:00', location: 'Sala de conciliación · Sede Caracas' });

const byMatter = (list, q) => (q.matter_id ? list.filter((x) => String(x.matter.id) === String(q.matter_id)) : list);
const stageById = (id) => Object.values(STAGES).flat().find((s) => s.id === id);
function applyCf(target, list = []) {
  for (const v of list) {
    const f = target.custom_field_values.find((x) => x.id === v.id || (v.custom_field && x.custom_field.id === v.custom_field.id));
    if (f) f.value = v.value; else target.custom_field_values.push(cf(v.custom_field.id, v.value));
  }
}
function contactFrom(body, prev = {}) {
  const c = { ...prev, type: 'Person', first_name: body.first_name, last_name: body.last_name, name: `${body.first_name} ${body.last_name}`, date_of_birth: body.date_of_birth,
    email_addresses: body.email_addresses || prev.email_addresses || [], phone_numbers: body.phone_numbers || prev.phone_numbers || [], addresses: body.addresses || prev.addresses || [],
    custom_field_values: prev.custom_field_values || [] };
  applyCf(c, body.custom_field_values);
  return c;
}

async function call(sess, method, path, { query = {}, body } = {}) {
  const me = sess.mockUser || U.diego;
  const [res, id, sub] = path.split('/');
  if (path === 'users/who_am_i') return me;
  if (res === 'users') return Object.values(U);
  if (res === 'groups') return (GRUPOS[query.user_id] || []).map((name) => ({ name }));
  if (res === 'matter_stages') return STAGES[query.practice_area_id];
  if (res === 'document_templates') { if (method === 'POST') { const t = { id: ++seq, filename: body.filename }; db.templates.push(t); return t; } return db.templates; }
  if (res === 'document_automations') {
    if (method === 'GET') return { id, state: 'completed' };
    const m = db.matters.find((x) => x.id === body.matter.id);
    const d = { id: ++seq, matter: { id: m.id }, name: body.filename + (body.formats[0] === 'original' ? '.docx' : '.pdf'), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), latest_document_version: { version_number: 1 } };
    db.documents.push(d); db.versions[d.id] = [{ id: ++seq, version_number: 1, created_at: d.created_at, creator: { name: me.name }, size: 20000 }];
    return { id: ++seq, state: 'completed' };
  }
  if (res === 'contacts') {
    if (method === 'POST') { const c = contactFrom(body, { id: ++seq, created_at: new Date().toISOString() }); db.contacts.push(c); return c; }
    if (id && method === 'PATCH') { const i = db.contacts.findIndex((x) => String(x.id) === id); db.contacts[i] = contactFrom(body, db.contacts[i]); return db.contacts[i]; }
    if (id) return db.contacts.find((x) => String(x.id) === id);
    return [...db.contacts].sort((a, b) => a.name.localeCompare(b.name));
  }
  if (res === 'relationships') {
    if (method === 'POST') { const c = db.contacts.find((x) => x.id === body.contact.id); const r = { id: ++seq, description: body.description, matter: body.matter, contact: { id: c.id, name: c.name } }; db.relationships.push(r); return r; }
    return byMatter(db.relationships, query);
  }
  if (res === 'matters') {
    if (method === 'POST') {
      const c = db.contacts.find((x) => x.id === body.client.id);
      const m = { id: ++seq, display_number: `CJ-2026-${String(db.matters.length + 1).padStart(5, '0')}`, status: 'Open', open_date: body.open_date, close_date: null, description: body.description, client: { id: c.id, name: c.name }, practice_area: area(body.practice_area.id), matter_stage: STAGES[body.practice_area.id][0],
        responsible_attorney: { id: body.responsible_attorney.id, name: Object.values(U).find((u) => u.id === body.responsible_attorney.id).name },
        responsible_staff: { id: body.responsible_staff.id, name: Object.values(U).find((u) => u.id === body.responsible_staff.id).name }, custom_field_values: [] };
      applyCf(m, body.custom_field_values); db.matters.unshift(m); return m;
    }
    if (id) {
      const m = db.matters.find((x) => String(x.id) === id);
      if (method === 'PATCH') {
        if (body.matter_stage) m.matter_stage = stageById(body.matter_stage.id);
        if (body.status) { m.status = body.status; m.close_date = body.close_date; }
        if (body.description) m.description = body.description;
        if (body.open_date) m.open_date = body.open_date;
        for (const k of ['responsible_attorney', 'responsible_staff']) if (body[k]) m[k] = { id: body[k].id, name: Object.values(U).find((u) => u.id === body[k].id).name };
        applyCf(m, body.custom_field_values);
      }
      return m;
    }
    return db.matters.filter((m) => !query.client_id || String(m.client.id) === String(query.client_id));
  }
  if (res === 'documents' && sub === 'versions') return [...(db.versions[id] || [])].reverse();
  if (res === 'documents' && method === 'DELETE') { db.documents = db.documents.filter((d) => String(d.id) !== id); return null; }
  if (res === 'documents' && method === 'GET' && id && !sub) { const d = db.documents.find((x) => String(x.id) === id); return { ...d, matter: { id: d.matter.id, display_number: db.matters.find((x) => x.id === d.matter.id)?.display_number } }; }
  if (res === 'notes' && method === 'GET' && !query.matter_id) return db.notes.map((n) => ({ ...n, matter: { id: n.matter.id, display_number: db.matters.find((x) => x.id === n.matter.id)?.display_number } }));
  if (res === 'documents' && method === 'GET' && !id && !query.matter_id) return db.documents.map((d) => ({ ...d, matter: { id: d.matter.id, display_number: db.matters.find((x) => x.id === d.matter.id)?.display_number } }));
  for (const k of ['tasks', 'notes', 'documents', 'calendar_entries']) {
    if (res !== k) continue;
    if (method === 'GET') return byMatter(db[k], query);
    if (method === 'POST') {
      const m = db.matters.find((x) => x.id === body.matter.id);
      const x = { id: ++seq, created_at: new Date().toISOString(), author: { name: me.name }, status: 'pending', ...body, matter: { id: m.id, display_number: m.display_number } };
      if (k === 'tasks') x.assignee = { id: body.assignee.id, name: Object.values(U).find((u) => u.id === body.assignee.id).name };
      db[k].push(x); return x;
    }
    if (method === 'PATCH') { const x = db[k].find((t) => String(t.id) === id); Object.assign(x, body); if (k === 'tasks') x.completed_at = body.status === 'complete' ? new Date().toISOString() : null; return x; }
  }
  return null;
}
async function uploadDocument(sess, { matterId, documentId, name }) {
  const me = sess.mockUser || U.diego, now = new Date().toISOString();
  if (documentId) {
    const d = db.documents.find((x) => String(x.id) === String(documentId));
    d.latest_document_version.version_number++; d.updated_at = now;
    db.versions[d.id].push({ id: ++seq, version_number: d.latest_document_version.version_number, created_at: now, creator: { name: me.name }, size: 30000 });
    return d;
  }
  const d = { id: ++seq, matter: { id: Number(matterId) }, name, created_at: now, updated_at: now, latest_document_version: { version_number: 1 } };
  db.documents.push(d); db.versions[d.id] = [{ id: ++seq, version_number: 1, created_at: now, creator: { name: me.name }, size: 30000 }];
  return d;
}
module.exports = { call, uploadDocument, downloadUrl: async () => null, users: U };
