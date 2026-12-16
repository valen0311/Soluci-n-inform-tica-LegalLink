// LegalLink · servidor del portal (Node.js + Express)
// Capa de presentación: /public (HTML/CSS/JS)
// Capa de lógica: este archivo (reglas de rol, precondiciones, flujo de valor)
// Capa de datos: Clio Manage vía API REST v4 (no hay base de datos propia)
// Lee el archivo .env si existe (claves de Clio; nunca se sube a GitHub)
const fs = require('fs');
if (fs.existsSync(__dirname + '/.env')) {
  for (const line of fs.readFileSync(__dirname + '/.env', 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const C = require('./src/config');

const MOCK = process.env.CLIO_MOCK === '1' || process.argv.includes('--demo');
const clio = MOCK ? require('./src/mock') : require('./src/clio');
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
const PORT = process.env.PORT || 3000;
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

app.set('trust proxy', 1);
// Clio solo acepta http://127.0.0.1 como retorno local: si se abre "localhost", se redirige
app.use((req, res, next) => {
  if (!MOCK && /^localhost(:\d+)?$/.test(req.headers.host || '')) return res.redirect(`http://127.0.0.1:${PORT}${req.originalUrl}`);
  next();
});
app.use(express.json({ limit: '1mb' }));

// ---------- Sesiones (en memoria; cookie firmada, httpOnly y segura) ----------
const sessions = new Map();
const sign = (v) => v + '.' + crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
function readSid(req) {
  const m = /(?:^|;\s*)ll_sid=([^;]+)/.exec(req.headers.cookie || '');
  if (!m) return null;
  const raw = decodeURIComponent(m[1]); const sid = raw.slice(0, raw.lastIndexOf('.'));
  return sign(sid) === raw ? sid : null;
}
app.use((req, res, next) => {
  let sid = readSid(req);
  if (!sid || !sessions.has(sid)) {
    sid = crypto.randomBytes(24).toString('base64url');
    sessions.set(sid, {});
    res.setHeader('Set-Cookie', `ll_sid=${encodeURIComponent(sign(sid))}; Path=/; HttpOnly; SameSite=Lax${(process.env.CLIO_REDIRECT_URI || '').startsWith('https') ? '; Secure' : ''}; Max-Age=604800`);
  }
  req.sid = sid; req.s = sessions.get(sid);
  next();
});

// Cabeceras de seguridad. Abu se muestra en un iframe (frame-src).
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', `default-src 'self'; frame-src ${C.ABU_URL}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:`);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// ---------- Inicio de sesión con Clio (OAuth 2.0) ----------
async function loadProfile(s) {
  const me = await clio.call(s, 'GET', 'users/who_am_i', { query: { fields: 'id,name,subscription_type,roles' } });
  const groups = await clio.call(s, 'GET', 'groups', { query: { user_id: me.id, fields: 'id,name' } });
  const names = groups.map((g) => g.name);
  let rol = 'estudiante';
  if (names.includes(C.GRUPOS.profesores)) rol = 'profesor';
  else if ((me.roles || []).includes('admin')) rol = 'coordinador';
  s.user = { id: me.id, nombre: me.name, rol };
}
app.get('/auth/login', async (req, res) => {
  if (MOCK) {
    const who = { estudiante: 'diego', profesor: 'adriangel', coordinador: 'valentina' }[req.query.como] || 'diego';
    req.s.tokens = {}; req.s.mockUser = clio.users[who];
    await loadProfile(req.s); return res.redirect('/');
  }
  req.s.state = crypto.randomBytes(16).toString('hex');
  res.redirect(clio.authorizeUrl(req.s.state));
});
app.get('/auth/callback', async (req, res) => {
  try {
    if (!req.query.code || req.query.state !== req.s.state) return res.redirect('/?error=acceso');
    req.s.tokens = await clio.exchangeCode(req.query.code);
    delete req.s.state;
    await loadProfile(req.s);
    res.redirect('/');
  } catch (e) { console.error(e); res.redirect('/?error=clio'); }
});
app.get('/estado', (req, res) => res.json({ mock: MOCK }));
app.get('/auth/logout', (req, res) => { sessions.delete(req.sid); res.redirect('/'); });

// ---------- Utilidades ----------
const api = express.Router();
api.use((req, res, next) => (req.s.user ? next() : res.status(401).json({ error: 'Inicia sesión con Clio' })));
const soloProfesor = (req, res, next) => (req.s.user.rol !== 'estudiante' ? next() : res.status(403).json({ error: 'Solo el profesor puede hacer esto' }));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e.message); res.status(e.status && e.status < 500 ? 400 : e.status === 503 ? 503 : 500).json({ error: e.message }); });
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });

const MATTER_FIELDS = 'id,display_number,status,open_date,close_date,description,client{id,name},practice_area{id,name},matter_stage{id,name},responsible_attorney{id,name},responsible_staff{id,name},custom_field_values{id,value,field_name,custom_field}';
const stageCache = {};
async function stagesFor(s, areaId) {
  if (!stageCache[areaId]) stageCache[areaId] = (await clio.call(s, 'GET', 'matter_stages', { query: { practice_area_id: areaId, fields: 'id,name,order' } })).sort((a, b) => a.order - b.order);
  return stageCache[areaId];
}
const nombreOpcion = (campo, valor) => Object.entries(C.OPCIONES[campo]).find(([, v]) => v === valor)?.[0] || null;
async function shapeMatter(s, m) {
  const cf = (id) => m.custom_field_values?.find((v) => v.custom_field?.id === id);
  const fases = await stagesFor(s, m.practice_area.id);
  const idx = fases.findIndex((f) => f.id === m.matter_stage?.id);
  return {
    id: m.id, numero: m.display_number, estado: m.status, apertura: m.open_date, cierre: m.close_date,
    descripcion: m.description, solicitante: m.client?.name, area: m.practice_area.name, areaId: m.practice_area.id,
    profesor: m.responsible_attorney, estudiante: m.responsible_staff,
    materia: nombreOpcion('materia', cf(C.CAMPOS.materia)?.value), sede: nombreOpcion('sede', cf(C.CAMPOS.sede)?.value),
    resultado: nombreOpcion('resultado', cf(C.CAMPOS.resultado)?.value),
    fases: fases.map((f) => f.name), faseActual: idx,
  };
}
async function getMatter(s, id) {
  const m = await clio.call(s, 'GET', `matters/${id}`, { query: { fields: MATTER_FIELDS } });
  return { raw: m, caso: await shapeMatter(s, m) };
}
async function moverFase(s, m, idx) {
  const fases = await stagesFor(s, m.practice_area.id);
  await clio.call(s, 'PATCH', `matters/${m.id}`, { body: { matter_stage: { id: fases[idx].id } } });
}
const nota = (s, matterId, subject, detail) => clio.call(s, 'POST', 'notes', { body: { type: 'Matter', matter: { id: Number(matterId) }, subject, detail } });

api.get('/me', (req, res) => res.json({ ...req.s.user, abu: C.ABU_URL, opciones: { materia: Object.keys(C.OPCIONES.materia), sede: Object.keys(C.OPCIONES.sede) }, resultadosPorArea: C.RESULTADOS_POR_AREA, areas: C.AREAS, mock: MOCK }));

// RF-07: casos (Clio ya filtra por permisos: cada usuario ve solo los de su comisión)
api.get('/casos', wrap(async (req, res) => {
  const ms = await clio.call(req.s, 'GET', 'matters', { query: { fields: MATTER_FIELDS, limit: 200, order: 'id(desc)' } });
  let casos = await Promise.all(ms.map((m) => shapeMatter(req.s, m)));
  if (req.s.user.rol === 'estudiante') casos = casos.filter((c) => c.estudiante?.id === req.s.user.id);
  res.json(casos);
}));

api.get('/casos/:id', wrap(async (req, res) => {
  const id = req.params.id, q = (fields) => ({ query: { matter_id: id, fields } });
  const [{ caso }, actividades, documentos, notas, audiencias] = await Promise.all([
    getMatter(req.s, id),
    clio.call(req.s, 'GET', 'tasks', q('id,name,due_at,status,assignee{id,name}')),
    clio.call(req.s, 'GET', 'documents', q('id,name,updated_at,latest_document_version{version_number}')),
    clio.call(req.s, 'GET', 'notes', { query: { matter_id: id, type: 'Matter', fields: 'id,subject,detail,created_at,author{name}' } }),
    clio.call(req.s, 'GET', 'calendar_entries', q('id,summary,start_at,end_at,location')),
  ]);
  res.json({ ...caso, actividades, documentos, notas: notas.sort((a, b) => b.created_at.localeCompare(a.created_at)), audiencias });
}));

// RF-05: registrar solicitante y expediente (2 campos de texto + listas)
api.post('/casos', wrap(async (req, res) => {
  const { nombre, apellido, cedula, area, materia, sede, descripcion } = req.body;
  if (!nombre?.trim() || !apellido?.trim()) throw bad('Escribe el nombre y el apellido del solicitante');
  if (!/^[VE]-?\d{6,9}$/i.test(cedula || '')) throw bad('La cédula debe tener el formato V-12345678');
  if (!C.AREAS[area]) throw bad('Elige el área: asesoría o conciliación');
  if (!C.OPCIONES.materia[materia] || !C.OPCIONES.sede[sede]) throw bad('Elige la materia y la sede');
  if (!descripcion?.trim() || descripcion.trim().length < 15) throw bad('Describe el caso en al menos una frase');
  const contacto = await clio.call(req.s, 'POST', 'contacts', { query: { fields: 'id,name' }, body: {
    type: 'Person', first_name: nombre.trim(), last_name: apellido.trim(),
    custom_field_values: [{ custom_field: { id: C.CAMPOS.cedula }, value: cedula.toUpperCase() }],
  } });
  const body = {
    client: { id: contacto.id }, description: descripcion.trim(), practice_area: { id: C.AREAS[area] },
    status: 'Open', open_date: hoy(), group: { id: C.GRUPO_COMISION },
    custom_field_values: [
      { custom_field: { id: C.CAMPOS.materia }, value: C.OPCIONES.materia[materia] },
      { custom_field: { id: C.CAMPOS.sede }, value: C.OPCIONES.sede[sede] },
    ],
  };
  if (req.s.user.rol === 'estudiante') body.responsible_staff = { id: req.s.user.id };
  const m = await clio.call(req.s, 'POST', 'matters', { query: { fields: 'id,display_number' }, body });
  res.json({ id: m.id, numero: m.display_number });
}));

// Avanzar fase con validación inmediata de precondiciones
api.post('/casos/:id/avanzar', wrap(async (req, res) => {
  const { raw, caso } = await getMatter(req.s, req.params.id);
  if (caso.estado !== 'Open') throw bad('El caso ya está cerrado');
  const sig = caso.faseActual + 1;
  if (sig >= caso.fases.length) throw bad('El caso ya está en la última fase');
  if (sig === 4) {
    const docs = await clio.call(req.s, 'GET', 'documents', { query: { matter_id: raw.id, fields: 'id' } });
    if (!docs.length) throw bad('Sube el borrador antes de enviarlo a revisión del profesor');
  }
  if (sig === 5) throw bad('Solo el profesor aprueba el paso a la última fase (desde su bandeja de revisión)');
  await moverFase(req.s, raw, sig);
  res.json({ ok: true, fase: caso.fases[sig] });
}));

// RF-01..04 → RF-07: el puente entre Abu y Clio
api.post('/casos/:id/notas', wrap(async (req, res) => {
  const { titulo, texto } = req.body;
  if (!texto?.trim()) throw bad('Pega el análisis de Abu antes de guardar');
  const n = await nota(req.s, req.params.id, (titulo?.trim() || 'Análisis con Abu').slice(0, 120), texto.trim());
  res.json(n);
}));

// RF-09: documentos con versionado
api.post('/casos/:id/documentos', upload.single('archivo'), wrap(async (req, res) => {
  if (!req.file) throw bad('Elige un archivo');
  const name = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  const d = await clio.uploadDocument(req.s, { matterId: req.params.id, documentId: req.body.documentoId || null, name, buffer: req.file.buffer, contentType: req.file.mimetype });
  res.json(d);
}));
api.get('/documentos/:id/descargar', wrap(async (req, res) => {
  const url = await clio.downloadUrl(req.s, req.params.id);
  if (!url) throw bad('Descarga no disponible en modo de desarrollo');
  res.redirect(url);
}));

// RF-08 / RF-10: actividades y plazos
api.post('/casos/:id/actividades', wrap(async (req, res) => {
  const { nombre, fecha } = req.body;
  if (!nombre?.trim()) throw bad('Escribe la actividad');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || fecha < hoy()) throw bad('El plazo debe ser hoy o una fecha futura');
  const t = await clio.call(req.s, 'POST', 'tasks', { body: { name: nombre.trim(), due_at: fecha, matter: { id: Number(req.params.id) }, assignee: { id: req.s.user.id, type: 'User' } } });
  res.json(t);
}));
api.post('/actividades/:id/completar', wrap(async (req, res) => {
  res.json(await clio.call(req.s, 'PATCH', `tasks/${req.params.id}`, { body: { status: 'complete' } }));
}));

// ---------- Acciones del profesor ----------
api.get('/estudiantes', soloProfesor, wrap(async (req, res) => {
  const us = await clio.call(req.s, 'GET', 'users', { query: { fields: 'id,name,subscription_type,enabled' } });
  res.json(us.filter((u) => u.subscription_type === 'NonAttorney').map((u) => ({ id: u.id, nombre: u.name })));
}));
// RF-06
api.post('/casos/:id/asignar', soloProfesor, wrap(async (req, res) => {
  if (!req.body.estudianteId) throw bad('Elige un estudiante');
  await clio.call(req.s, 'PATCH', `matters/${req.params.id}`, { body: { responsible_staff: { id: Number(req.body.estudianteId) } } });
  res.json({ ok: true });
}));
// RF-08: audiencias en el calendario de la clínica
api.post('/casos/:id/audiencias', soloProfesor, wrap(async (req, res) => {
  const { titulo, inicio, lugar } = req.body;
  if (!inicio || new Date(inicio) < new Date()) throw bad('La audiencia debe ser en una fecha futura');
  const { caso } = await getMatter(req.s, req.params.id);
  const start = new Date(inicio + '-04:00'), end = new Date(start.getTime() + 3600000);
  const e = await clio.call(req.s, 'POST', 'calendar_entries', { body: {
    summary: `${titulo?.trim() || 'Audiencia'} · ${caso.numero}`, start_at: start.toISOString(), end_at: end.toISOString(),
    location: lugar?.trim() || '', calendar_owner: { id: C.CALENDARIO_CLINICA }, matter: { id: Number(req.params.id) },
  } });
  res.json(e);
}));
// RF-09: revisión (aprobar u observar)
api.post('/casos/:id/revision', soloProfesor, wrap(async (req, res) => {
  const { decision, comentario } = req.body;
  const { raw, caso } = await getMatter(req.s, req.params.id);
  if (caso.faseActual !== 4) throw bad('El caso no está esperando revisión');
  if (decision === 'observar' && !comentario?.trim()) throw bad('Escribe qué debe corregir el estudiante');
  if (decision === 'aprobar') {
    await moverFase(req.s, raw, 5);
    await nota(req.s, raw.id, `Borrador aprobado por ${req.s.user.nombre}`, comentario?.trim() || 'Aprobado sin observaciones.');
  } else if (decision === 'observar') {
    await moverFase(req.s, raw, 3);
    await nota(req.s, raw.id, `Observaciones de ${req.s.user.nombre}`, comentario.trim());
  } else throw bad('Decisión no válida');
  res.json({ ok: true });
}));
// RF-11: cierre con resultado (no se cierra sin resultado)
api.post('/casos/:id/cerrar', soloProfesor, wrap(async (req, res) => {
  const { resultado } = req.body;
  const { raw, caso } = await getMatter(req.s, req.params.id);
  if (caso.estado !== 'Open') throw bad('El caso ya está cerrado');
  if (caso.faseActual !== caso.fases.length - 1) throw bad('Primero aprueba el borrador: el caso debe estar en la última fase');
  if (!C.RESULTADOS_POR_AREA[caso.areaId].includes(resultado)) throw bad('Elige un resultado válido para esta área');
  const actual = raw.custom_field_values.find((v) => v.custom_field?.id === C.CAMPOS.resultado);
  const cfv = actual?.id ? { id: actual.id, value: C.OPCIONES.resultado[resultado] } : { custom_field: { id: C.CAMPOS.resultado }, value: C.OPCIONES.resultado[resultado] };
  await clio.call(req.s, 'PATCH', `matters/${raw.id}`, { body: { status: 'Closed', close_date: hoy(), custom_field_values: [cfv] } });
  res.json({ ok: true });
}));
// RF-12: indicadores
api.get('/indicadores', soloProfesor, wrap(async (req, res) => {
  const ms = await clio.call(req.s, 'GET', 'matters', { query: { fields: MATTER_FIELDS, limit: 200 } });
  const casos = await Promise.all(ms.map((m) => shapeMatter(req.s, m)));
  const dias = (c) => Math.round((new Date(c.cierre) - new Date(c.apertura)) / 86400000);
  const agrupar = (lista, key) => Object.values(lista.reduce((acc, c) => {
    const k = key(c) || 'Sin asignar'; (acc[k] ||= { nombre: k, casos: 0, dias: 0 }); acc[k].casos++; acc[k].dias += dias(c); return acc;
  }, {})).map((g) => ({ ...g, promedio: +(g.dias / g.casos).toFixed(1) }));
  const cerrados = casos.filter((c) => c.estado === 'Closed' && c.cierre);
  const abiertos = casos.filter((c) => c.estado === 'Open');
  res.json({
    abiertos: abiertos.length, cerrados: cerrados.length,
    promedioGeneral: cerrados.length ? +(cerrados.reduce((a, c) => a + dias(c), 0) / cerrados.length).toFixed(1) : null,
    porArea: agrupar(cerrados, (c) => c.area),
    porProfesor: agrupar(cerrados, (c) => c.profesor?.name),
    porResultado: Object.entries(cerrados.reduce((a, c) => ((a[c.resultado || 'Sin resultado'] = (a[c.resultado || 'Sin resultado'] || 0) + 1), a), {})).map(([nombre, casos]) => ({ nombre, casos })),
    enRevision: abiertos.filter((c) => c.faseActual === 4).length,
  });
}));

app.use('/api', api);
app.use(express.static('public', { extensions: ['html'] }));
app.get('*', (req, res) => res.sendFile(__dirname + '/public/index.html'));
app.listen(PORT, () => {
  console.log(`LegalLink en http://${MOCK ? 'localhost' : '127.0.0.1'}:${PORT}${MOCK ? ' (modo de desarrollo, datos de ejemplo)' : ' (conectado a Clio)'}`);
  if (!MOCK && !process.env.CLIO_CLIENT_ID) console.log('ATENCIÓN: falta el archivo .env con CLIO_CLIENT_ID y CLIO_CLIENT_SECRET');
});
