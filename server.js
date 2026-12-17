// LegalLink · servidor del portal (Node.js + Express)
// Capa de presentación: /public (HTML/CSS/JS)
// Capa de lógica: este archivo (roles, precondiciones y flujo de los procesos de Asesoría y Conciliación)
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
const path = require('path');
const multer = require('multer');
const C = require('./src/config');
const DOCS = require('./src/documentos');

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
// ---------- Webhooks de Clio (avisos en tiempo real; requieren dirección pública https) ----------
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const hookSecrets = new Map();   // id del webhook → secreto compartido
const avisos = [];               // últimos avisos recibidos (en memoria)
let avisoSeq = 0;
function textoAviso(modelo, evento, d) {
  const n = d.display_number || d.matter?.display_number || '';
  if (modelo === 'matter') return evento === 'created' ? `Nuevo expediente ${n}` : d.status === 'Closed' ? `${n} fue cerrado` : `${n} se actualizó${d.matter_stage?.name ? ` · fase «${d.matter_stage.name.replace(/^\d\.\s*/, '')}»` : ''}`;
  if (modelo === 'task') return `${n}: actividad «${d.name || ''}» ${d.status === 'complete' ? 'completada' : evento === 'created' ? 'creada' : 'actualizada'}`;
  if (modelo === 'document') return `${n}: documento «${d.name || ''}» ${evento === 'created' ? 'agregado' : 'actualizado'}`;
  return `${modelo} ${evento}`;
}
app.post('/webhooks/clio/:modelo', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  const secreto = req.get('X-Hook-Secret');
  if (secreto) { // activación: se devuelve el mismo secreto
    hookSecrets.set('modelo:' + req.params.modelo, secreto);
    res.set('X-Hook-Secret', secreto); return res.sendStatus(200);
  }
  const firma = req.get('X-Hook-Signature'), clave = hookSecrets.get('modelo:' + req.params.modelo);
  const verificado = !!(clave && firma && crypto.createHmac('sha256', clave).update(req.body).digest('hex') === firma);
  if (clave && firma && !verificado) return res.sendStatus(401);
  let body = {}; try { body = JSON.parse(req.body.toString('utf8') || '{}'); } catch {}
  const d = body.data || {}, evento = body.meta?.event || body.event || 'updated';
  const nuevo = { id: ++avisoSeq, t: new Date().toISOString(), modelo: req.params.modelo, evento, matterId: d.matter?.id || (req.params.modelo === 'matter' ? d.id : null), texto: textoAviso(req.params.modelo, evento, d), verificado };
  // Clio envía «updated» y «matter_closed» al cerrar: si el mismo aviso llegó hace menos de 10 s, no se repite
  if (avisos.some((a) => a.texto === nuevo.texto && Date.now() - Date.parse(a.t) < 10000)) return res.sendStatus(200);
  avisos.unshift(nuevo);
  avisos.length = Math.min(avisos.length, 50);
  res.sendStatus(200);
});
async function registrarWebhooks(s) {
  if (!PUBLIC_URL.startsWith('https://')) throw Object.assign(new Error('Los webhooks necesitan la dirección pública https del portal (PUBLIC_URL)'), { status: 400 });
  const existentes = await clio.call(s, 'GET', 'webhooks', { query: { fields: 'id,url' } }).catch(() => []);
  for (const w of existentes) if ((w.url || '').startsWith(PUBLIC_URL)) await clio.call(s, 'DELETE', `webhooks/${w.id}`).catch(() => {});
  const vence = new Date(Date.now() + 30 * 86400000).toISOString();
  const defs = [
    ['matter', ['created', 'updated', 'matter_closed'], 'id,display_number,status,matter_stage{name}'],
    ['task', ['created', 'updated'], 'id,name,status,matter{id,display_number}'],
    ['document', ['created', 'updated'], 'id,name,matter{id,display_number}'],
  ];
  const creados = [];
  for (const [model, events, fields] of defs) {
    const w = await clio.call(s, 'POST', 'webhooks', { query: { fields: 'id,status' }, body: { url: `${PUBLIC_URL}/webhooks/clio/${model}`, model, events, fields, expires_at: vence } });
    creados.push({ model, ...w });
  }
  console.log('Webhooks registrados en Clio:', creados.map((w) => `${w.model} (${w.status})`).join(', '));
  return creados;
}
let webhooksListos = false;

app.use(express.json({ limit: '2mb' }));

// ---------- Sesiones (en memoria; cookie firmada y httpOnly) ----------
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
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', `default-src 'self'; frame-src ${C.ABU_URL}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:`);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// ---------- Roles (desde los grupos de Clio) ----------
let usuariosCache = null;
// Rol de cada persona según los grupos de Clio (Profesores / Estudiantes); administradores = coordinación.
// Un usuario que no es administrador puede no ver los grupos de los demás: en ese caso se usa el rol que ya se
// había visto con otra cuenta y, si no hay, el tipo de usuario de Clio (abogado = profesor; los demás = estudiante).
const rolesVistos = new Map();
async function usuarios(s) {
  if (usuariosCache && usuariosCache.t > Date.now() - 300000) return usuariosCache.lista;
  const us = (await clio.call(s, 'GET', 'users', { query: { fields: 'id,name,subscription_type,enabled,roles' } })).filter((u) => u.enabled !== false);
  const lista = await Promise.all(us.map(async (u) => {
    const gs = await clio.call(s, 'GET', 'groups', { query: { user_id: u.id, fields: 'id,name' } }).catch(() => []);
    const n = gs.map((g) => g.name);
    let rol = n.includes(C.GRUPOS.profesores) ? 'profesor' : n.includes(C.GRUPOS.estudiantes) ? 'estudiante' : null;
    if (rol) rolesVistos.set(u.id, rol);
    if (!rol && (u.roles || []).includes('admin')) rol = 'coordinador';
    if (!rol) rol = rolesVistos.get(u.id) || (u.subscription_type === 'Attorney' ? 'profesor' : 'estudiante');
    return { id: u.id, nombre: u.name, rol };
  }));
  usuariosCache = { t: Date.now(), lista };
  return lista;
}
async function loadProfile(s) {
  const me = await clio.call(s, 'GET', 'users/who_am_i', { query: { fields: 'id,name' } });
  const u = (await usuarios(s)).find((x) => x.id === me.id) || { id: me.id, nombre: me.name, rol: 'estudiante' };
  s.user = u;
  if (u.rol !== 'estudiante') sincronizarPlantillas(s).catch((e) => console.warn('Plantillas:', e.message));
  if (u.rol !== 'estudiante' && !MOCK && PUBLIC_URL && !webhooksListos) { webhooksListos = true; registrarWebhooks(s).catch((e) => { webhooksListos = false; console.warn('Webhooks:', e.message); }); }
}

// Sube a Clio las plantillas de /plantillas que aún no existan (salidas de los procesos)
let plantillasCache = null;
async function plantillas(s) {
  if (!plantillasCache) {
    const ts = await clio.call(s, 'GET', 'document_templates', { query: { fields: 'id,filename', limit: 200 } });
    plantillasCache = Object.fromEntries(ts.map((t) => [t.filename, t.id]));
  }
  return plantillasCache;
}
async function sincronizarPlantillas(s) {
  const existentes = await plantillas(s);
  for (const nombre of Object.values(C.PLANTILLAS)) {
    if (existentes[nombre]) continue;
    const archivo = path.join(__dirname, 'plantillas', nombre.replace(/ /g, '_').normalize('NFD').replace(/[̀-ͯ]/g, ''));
    if (!fs.existsSync(archivo)) continue;
    const t = await clio.call(s, 'POST', 'document_templates', { query: { fields: 'id,filename' }, body: { file: fs.readFileSync(archivo).toString('base64'), filename: nombre, document_category: { id: C.CATEGORIA_ACTAS } } });
    existentes[nombre] = t.id;
    console.log('Plantilla creada en Clio:', nombre);
  }
}
async function generarDocumento(s, matterId, clave, nombre, formato = 'pdf') {
  const ids = await plantillas(s);
  const tplId = ids[C.PLANTILLAS[clave]];
  if (!tplId) throw bad(`Falta la plantilla «${C.PLANTILLAS[clave]}» en Clio`);
  const a = await clio.call(s, 'POST', 'document_automations', { query: { fields: 'id,state' }, body: { document_template: { id: tplId }, matter: { id: Number(matterId) }, filename: nombre, formats: [formato] } });
  for (let i = 0; i < 10 && a.state !== 'completed' && a.state !== 'failed'; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    Object.assign(a, await clio.call(s, 'GET', `document_automations/${a.id}`, { query: { fields: 'id,state' } }));
  }
  if (a.state === 'failed') throw bad('Clio no pudo generar el documento');
  return a;
}

// ---------- Inicio de sesión con Clio (OAuth 2.0) ----------
app.get('/auth/login', async (req, res) => {
  if (MOCK) {
    const who = { estudiante: 'diego', profesor: 'adriangel', coordinador: 'valentina', profesor2: 'marta' }[req.query.como] || 'diego';
    req.s.tokens = {}; req.s.mockUser = clio.users[who] || clio.users.diego;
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
  } catch (e) { console.error(e.message); res.redirect('/?error=clio'); }
});
app.get('/estado', (req, res) => res.json({ mock: MOCK }));
app.get('/auth/logout', (req, res) => { sessions.delete(req.sid); res.redirect(req.query.cambio ? '/?cambio=1' : '/'); });

// ---------- Utilidades ----------
const api = express.Router();
api.use((req, res, next) => (req.s.user ? next() : res.status(401).json({ error: 'Inicia sesión con Clio' })));
const rol = (...r) => (req, res, next) => (r.includes(req.s.user.rol) ? next() : res.status(403).json({ error: 'Tu rol no permite esta acción' }));
const supervisor = rol('profesor', 'coordinador');
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e.message); res.status(e.status && e.status < 500 ? 400 : e.status === 503 ? 503 : 500).json({ error: e.message }); });
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
const txt = (v) => (typeof v === 'string' ? v.trim() : '');
const CEDULA = /^[VE]-?\d{6,9}$/i;
const normCedula = (c) => { const m = /^([VE])-?(\d+)$/i.exec(c.replace(/\./g, '')); return m ? `${m[1].toUpperCase()}-${m[2]}` : c; };

const MATTER_FIELDS = 'id,display_number,status,open_date,close_date,description,client{id,name},practice_area{id,name},matter_stage{id,name},responsible_attorney{id,name},responsible_staff{id,name},custom_field_values{id,value,field_name,custom_field}';
const stageCache = {};
async function stagesFor(s, areaId) {
  if (!stageCache[areaId]) stageCache[areaId] = (await clio.call(s, 'GET', 'matter_stages', { query: { practice_area_id: areaId, fields: 'id,name,order' } })).sort((a, b) => a.order - b.order);
  return stageCache[areaId];
}
const nombreOpcion = (campo, valor) => Object.entries(C.OPCIONES[campo]).find(([, v]) => v === valor)?.[0] || null;
const cfv = (lista, id) => (lista || []).find((v) => v.custom_field?.id === id);
async function shapeMatter(s, m) {
  const fases = await stagesFor(s, m.practice_area.id);
  const idx = fases.findIndex((f) => f.id === m.matter_stage?.id);
  return {
    id: m.id, numero: m.display_number, estado: m.status, apertura: m.open_date, cierre: m.close_date,
    descripcion: m.description, solicitante: m.client, area: m.practice_area.name, areaId: m.practice_area.id,
    proceso: m.practice_area.id === C.AREAS.conciliacion ? 'conciliacion' : 'asesoria',
    profesor: m.responsible_attorney, estudiante: m.responsible_staff,
    materia: nombreOpcion('materia', cfv(m.custom_field_values, C.CAMPOS.materia)?.value),
    sede: nombreOpcion('sede', cfv(m.custom_field_values, C.CAMPOS.sede)?.value),
    resultado: nombreOpcion('resultado', cfv(m.custom_field_values, C.CAMPOS.resultado)?.value),
    fases: fases.map((f) => f.name), faseActual: Math.max(idx, 0),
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
// Escribe un campo personalizado: si ya tiene registro se actualiza por su id, si no se crea
const valorCampo = (lista, campoId, valor) => { const a = cfv(lista, campoId); return a?.id ? { id: a.id, value: valor } : { custom_field: { id: campoId }, value: valor }; };
async function cerrar(s, raw, resultado) {
  await clio.call(s, 'PATCH', `matters/${raw.id}`, { body: { status: 'Closed', close_date: hoy(), custom_field_values: [valorCampo(raw.custom_field_values, C.CAMPOS.resultado, C.OPCIONES.resultado[resultado])] } });
}
// Revisar, firmar, cerrar o editar un expediente: la coordinación, o el profesor asesor ASIGNADO a ese expediente
const esSuProfesor = (u, caso) => u.rol === 'coordinador' || (u.rol === 'profesor' && caso.profesor?.id === u.id);
const noAsignado = (caso) => bad(`Este expediente está asignado al profesor ${caso.profesor?.name || 'asesor'}: solo él o la coordinación pueden hacerlo`);
const puedeVer = (u, caso) => u.rol !== 'estudiante' || caso.estudiante?.id === u.id;

// ---------- Contactos (personas: solicitantes y contrapartes) ----------
const CONTACT_FIELDS = 'id,name,first_name,last_name,date_of_birth,created_at,email_addresses{name,address,default_email},phone_numbers{name,number,default_number},addresses{name,street,city,province,country},custom_field_values{id,value,field_name,custom_field}';
function shapeContacto(c) {
  const ad = c.addresses?.[0] || {};
  return {
    id: c.id, nombre: c.name, nombres: c.first_name, apellidos: c.last_name, nacimiento: c.date_of_birth,
    correo: c.email_addresses?.[0]?.address || '', telefono: c.phone_numbers?.[0]?.number || '',
    direccion: ad.street || '', ciudad: ad.city || '', estado: ad.province || '',
    cedula: cfv(c.custom_field_values, C.CAMPOS.cedula)?.value || '',
    ingresos: nombreOpcion('ingresos', cfv(c.custom_field_values, C.CAMPOS.ingresos)?.value),
    creado: c.created_at,
  };
}
function bodyContacto(d, actual) {
  const nombres = txt(d.nombres), apellidos = txt(d.apellidos), cedula = txt(d.cedula);
  if (!nombres || !apellidos) throw bad('Escribe los nombres y los apellidos');
  if (!CEDULA.test(cedula.replace(/\./g, ''))) throw bad('La cédula debe tener el formato V-12345678');
  if (d.correo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.correo)) throw bad('El correo no es válido');
  if (d.telefono && !/^[+\d\s()-]{7,20}$/.test(d.telefono)) throw bad('El teléfono no es válido');
  if (d.nacimiento && !/^\d{4}-\d{2}-\d{2}$/.test(d.nacimiento)) throw bad('La fecha de nacimiento no es válida');
  const body = {
    type: 'Person', first_name: nombres, last_name: apellidos, date_of_birth: d.nacimiento || null,
    custom_field_values: [valorCampo(actual?.custom_field_values, C.CAMPOS.cedula, normCedula(cedula))],
  };
  if (d.ingresos) {
    if (!C.OPCIONES.ingresos[d.ingresos]) throw bad('Elige un nivel de ingresos válido');
    body.custom_field_values.push(valorCampo(actual?.custom_field_values, C.CAMPOS.ingresos, C.OPCIONES.ingresos[d.ingresos]));
  }
  if (d.correo) body.email_addresses = [{ name: 'Home', address: txt(d.correo), default_email: true }];
  if (d.telefono) body.phone_numbers = [{ name: 'Mobile', number: txt(d.telefono), default_number: true }];
  if (d.direccion || d.ciudad) body.addresses = [{ name: 'Home', street: txt(d.direccion), city: txt(d.ciudad), province: txt(d.estado), country: 'Venezuela' }];
  return body;
}
api.get('/contactos', wrap(async (req, res) => {
  const cs = await clio.call(req.s, 'GET', 'contacts', { query: { type: 'Person', fields: CONTACT_FIELDS, limit: 200, order: 'name(asc)' } });
  res.json(cs.map(shapeContacto));
}));
api.get('/contactos/:id', wrap(async (req, res) => {
  const c = await clio.call(req.s, 'GET', `contacts/${req.params.id}`, { query: { fields: CONTACT_FIELDS } });
  const ms = await clio.call(req.s, 'GET', 'matters', { query: { client_id: req.params.id, fields: MATTER_FIELDS } });
  const casos = (await Promise.all(ms.map((m) => shapeMatter(req.s, m)))).filter((x) => puedeVer(req.s.user, x));
  res.json({ ...shapeContacto(c), casos });
}));
api.post('/contactos', wrap(async (req, res) => {
  const c = await clio.call(req.s, 'POST', 'contacts', { query: { fields: 'id,name' }, body: bodyContacto(req.body) });
  res.json(c);
}));
api.patch('/contactos/:id', wrap(async (req, res) => {
  const actual = await clio.call(req.s, 'GET', `contacts/${req.params.id}`, { query: { fields: 'id,custom_field_values{id,value,custom_field}' } });
  res.json(await clio.call(req.s, 'PATCH', `contacts/${req.params.id}`, { query: { fields: 'id,name' }, body: bodyContacto(req.body, actual) }));
}));

// ---------- Datos generales ----------
api.get('/me', wrap(async (req, res) => {
  res.json({ ...req.s.user, abu: C.ABU_URL, mock: MOCK, opciones: { materia: Object.keys(C.OPCIONES.materia), sede: Object.keys(C.OPCIONES.sede), ingresos: Object.keys(C.OPCIONES.ingresos) }, resultadosPorArea: C.RESULTADOS_POR_AREA, areas: C.AREAS });
}));
api.get('/usuarios', wrap(async (req, res) => res.json(await usuarios(req.s))));
api.get('/avisos', wrap(async (req, res) => res.json({ activos: !!PUBLIC_URL && !MOCK, avisos: avisos.filter((a) => a.id > Number(req.query.desde || 0)) })));
api.post('/webhooks/registrar', supervisor, wrap(async (req, res) => { const w = await registrarWebhooks(req.s); webhooksListos = true; res.json(w); }));

// ---------- Expedientes ----------
api.get('/casos', wrap(async (req, res) => {
  const ms = await clio.call(req.s, 'GET', 'matters', { query: { fields: MATTER_FIELDS, limit: 200, order: 'id(desc)' } });
  const casos = (await Promise.all(ms.map((m) => shapeMatter(req.s, m)))).filter((c) => puedeVer(req.s.user, c));
  res.json(casos);
}));

async function casoCompleto(s, id, u) {
  const q = (fields, extra = {}) => ({ query: { matter_id: id, fields, ...extra } });
  const { caso } = await getMatter(s, id);
  if (u && !puedeVer(u, caso)) throw Object.assign(new Error('Este expediente no está asignado a ti'), { status: 403 });
  const [actividades, documentos, notas, audiencias, relaciones, solicitante] = await Promise.all([
    clio.call(s, 'GET', 'tasks', q('id,name,description,priority,due_at,status,completed_at,assignee{id,name}')),
    clio.call(s, 'GET', 'documents', q('id,name,created_at,updated_at,latest_document_version{version_number}')),
    clio.call(s, 'GET', 'notes', q('id,subject,detail,created_at,author{name}', { type: 'Matter' })),
    clio.call(s, 'GET', 'calendar_entries', q('id,summary,description,start_at,end_at,location')),
    clio.call(s, 'GET', 'relationships', q('id,description,contact{id,name}')),
    caso.solicitante?.id ? clio.call(s, 'GET', `contacts/${caso.solicitante.id}`, { query: { fields: CONTACT_FIELDS } }).then(shapeContacto) : null,
  ]);
  const contrapartes = await Promise.all(relaciones.filter((r) => /contraparte/i.test(r.description || '')).map(async (r) => {
    const c = await clio.call(s, 'GET', `contacts/${r.contact.id}`, { query: { fields: CONTACT_FIELDS } }).then(shapeContacto).catch(() => ({}));
    return { relacion: r.id, ...r.contact, cedula: c.cedula, telefono: c.telefono };
  }));
  return { ...caso, solicitante, actividades, documentos, notas: notas.sort((a, b) => b.created_at.localeCompare(a.created_at)), audiencias: audiencias.sort((a, b) => a.start_at.localeCompare(b.start_at)), contrapartes };
}
api.get('/casos/:id', wrap(async (req, res) => res.json(await casoCompleto(req.s, req.params.id, req.s.user))));

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const subirGenerado = (s, matterId, nombre, buffer) => clio.uploadDocument(s, { matterId, name: nombre + '.docx', buffer, contentType: DOCX });
async function remitir(s, caso, institucion, motivo) {
  await subirGenerado(s, caso.id, `Oficio de remisión ${caso.numero}`, await DOCS.oficioRemision({ caso, institucion, motivo }));
  const completo = await casoCompleto(s, caso.id);
  await subirGenerado(s, caso.id, `Copia del expediente ${caso.numero}`, await DOCS.copiaExpediente({ caso: completo }));
}

// RF-05 + RF-06: registro del expediente (solicitante, contraparte, responsables)
async function contactoId(s, dato, etiqueta) {
  if (dato?.id) return Number(dato.id);
  if (dato?.nuevo) return (await clio.call(s, 'POST', 'contacts', { query: { fields: 'id' }, body: bodyContacto(dato.nuevo) })).id;
  throw bad(`Elige o registra ${etiqueta}`);
}
api.post('/casos', wrap(async (req, res) => {
  const d = req.body, u = req.s.user;
  if (!C.AREAS[d.area]) throw bad('Elige el área: asesoría o conciliación');
  if (!C.OPCIONES.materia[d.materia] || !C.OPCIONES.sede[d.sede]) throw bad('Elige la materia y la sede');
  if (txt(d.descripcion).length < 15) throw bad('Describe la necesidad del solicitante en al menos una frase');
  if (d.apertura && (!/^\d{4}-\d{2}-\d{2}$/.test(d.apertura) || d.apertura > hoy())) throw bad('La fecha de apertura no puede ser futura');
  const equipo = await usuarios(req.s);
  const profesor = equipo.find((x) => x.id === Number(d.profesorId) && x.rol === 'profesor');
  if (!profesor) throw bad('Asigna un profesor asesor');
  const estudianteId = u.rol === 'estudiante' ? u.id : Number(d.estudianteId);
  if (!equipo.find((x) => x.id === estudianteId && x.rol === 'estudiante')) throw bad('Asigna un estudiante responsable');
  if (d.area === 'conciliacion' && !d.contraparte) throw bad('La conciliación necesita una contraparte');
  const clienteId = await contactoId(req.s, d.solicitante, 'al solicitante');
  const contraparteId = d.area === 'conciliacion' ? await contactoId(req.s, d.contraparte, 'a la contraparte') : null;
  if (contraparteId && contraparteId === clienteId) throw bad('El solicitante y la contraparte deben ser personas distintas');
  const m = await clio.call(req.s, 'POST', 'matters', { query: { fields: 'id,display_number' }, body: {
    client: { id: clienteId }, description: txt(d.descripcion), practice_area: { id: C.AREAS[d.area] },
    status: 'Open', open_date: d.apertura || hoy(), group: { id: C.GRUPO_COMISION },
    responsible_attorney: { id: profesor.id }, responsible_staff: { id: estudianteId },
    custom_field_values: [
      { custom_field: { id: C.CAMPOS.materia }, value: C.OPCIONES.materia[d.materia] },
      { custom_field: { id: C.CAMPOS.sede }, value: C.OPCIONES.sede[d.sede] },
    ],
  } });
  if (contraparteId) await clio.call(req.s, 'POST', 'relationships', { body: { description: 'Contraparte', matter: { id: m.id }, contact: { id: contraparteId } } });
  res.json({ id: m.id, numero: m.display_number });
}));

// RF-07: editar expediente
api.patch('/casos/:id', supervisor, wrap(async (req, res) => {
  const d = req.body;
  const { raw, caso } = await getMatter(req.s, req.params.id);
  if (!esSuProfesor(req.s.user, caso)) throw noAsignado(caso);
  const body = {};
  if (d.descripcion !== undefined) { if (txt(d.descripcion).length < 15) throw bad('La descripción es muy corta'); body.description = txt(d.descripcion); }
  if (d.apertura) body.open_date = d.apertura;
  const cf = [];
  if (d.materia) cf.push(valorCampo(raw.custom_field_values, C.CAMPOS.materia, C.OPCIONES.materia[d.materia]));
  if (d.sede) cf.push(valorCampo(raw.custom_field_values, C.CAMPOS.sede, C.OPCIONES.sede[d.sede]));
  if (cf.length) body.custom_field_values = cf;
  const equipo = await usuarios(req.s);
  if (d.profesorId) { if (!equipo.find((x) => x.id === Number(d.profesorId) && x.rol === 'profesor')) throw bad('Profesor no válido'); body.responsible_attorney = { id: Number(d.profesorId) }; }
  if (d.estudianteId) { if (!equipo.find((x) => x.id === Number(d.estudianteId) && x.rol === 'estudiante')) throw bad('Estudiante no válido'); body.responsible_staff = { id: Number(d.estudianteId) }; }
  await clio.call(req.s, 'PATCH', `matters/${raw.id}`, { body });
  res.json({ ok: true });
}));

// ---------- Flujo guiado por fase (Visión: figura 5 Conciliación, figura 6 Asesoría) ----------
api.post('/casos/:id/paso', wrap(async (req, res) => {
  const d = req.body, u = req.s.user;
  const { raw, caso } = await getMatter(req.s, req.params.id);
  if (!puedeVer(u, caso)) throw bad('Este expediente no está asignado a ti');
  if (caso.estado !== 'Open') throw bad('El expediente ya está cerrado');
  const f = caso.faseActual, conc = caso.proceso === 'conciliacion', id = raw.id;
  const docs = () => clio.call(req.s, 'GET', 'documents', { query: { matter_id: id, fields: 'id,name,updated_at' } });
  let msg;

  if (d.accion === 'elegibilidad' && f === 0) {
    // ¿Puede ser atendida? (se revisa la certificación de ingresos)
    if (d.atendible === true) {
      const ds = await clio.call(req.s, 'GET', 'documents', { query: { matter_id: id, fields: 'id,name' } });
      if (!ds.some((x) => /ingreso/i.test(x.name))) throw bad('Falta la certificación de ingresos del solicitante: súbela antes de admitir el caso');
      await nota(req.s, id, 'Elegibilidad: caso atendible', txt(d.motivo) || 'Se verificó la solicitud, los recaudos y la certificación de ingresos.'); await moverFase(req.s, raw, 1); msg = 'Caso admitido';
    } else if (d.atendible === false) {
      if (!txt(d.motivo)) throw bad('Indica el motivo por el que no puede ser atendido');
      if (!txt(d.institucion)) throw bad('Indica la institución a la que se remite el caso');
      await nota(req.s, id, conc ? 'Asunto no conciliable' : 'Remisión del caso', `${txt(d.motivo)}\nRemitido a: ${txt(d.institucion)}`);
      await generarDocumento(req.s, id, conc ? 'noConciliable' : 'remision', `${conc ? 'Constancia de Asunto No Conciliable' : 'Constancia de Remisión'} ${caso.numero}`);
      const completo = await casoCompleto(req.s, id);
      await remitir(req.s, completo, txt(d.institucion), txt(d.motivo));
      await cerrar(req.s, raw, conc ? 'Asunto no conciliable' : 'Remitido');
      msg = `${conc ? 'Constancia de asunto no conciliable' : 'Constancia de remisión'}, oficio de remisión y copia del expediente generados; expediente cerrado`;
    } else throw bad('Indica si el caso puede ser atendido');
  } else if (d.accion === 'entrevista' && !conc && f === 1) {
    if (txt(d.resumen).length < 15) throw bad('Resume lo conversado en la entrevista');
    await nota(req.s, id, 'Entrevista inicial', txt(d.resumen)); await moverFase(req.s, raw, 2); msg = 'Entrevista registrada';
  } else if (d.accion === 'programacion' && conc && f === 1) {
    const aud = await clio.call(req.s, 'GET', 'calendar_entries', { query: { matter_id: id, fields: 'id' } });
    if (!aud.length) throw bad('Primero programa la audiencia en la pestaña Calendario');
    const ts = await clio.call(req.s, 'GET', 'tasks', { query: { matter_id: id, fields: 'id,name,status' } });
    const ds = await clio.call(req.s, 'GET', 'documents', { query: { matter_id: id, fields: 'id,name' } });
    if (!ds.some((x) => /^Citación a audiencia/i.test(x.name))) throw bad('Genera las citaciones a la audiencia para ambas partes');
    if (!ts.some((t) => /notific/i.test(t.name) && t.status === 'complete')) throw bad('Marca como hecha la actividad «Notificar a la contraparte»');
    await moverFase(req.s, raw, 2); msg = 'Audiencia programada y contraparte notificada';
  } else if (d.accion === 'confirmar' && conc && (f === 1 || f === 2)) {
    const quien = d.parte === 'contraparte' ? (await casoCompleto(req.s, id)).contrapartes[0]?.name : caso.solicitante?.name;
    if (!quien) throw bad('No hay contraparte registrada');
    await nota(req.s, id, `Confirmación de asistencia: ${quien}`, `${quien} confirmó su asistencia a la audiencia de conciliación.`); msg = 'Asistencia confirmada';
  } else if (d.accion === 'audiencia' && conc && f === 2) {
    if (d.asistieron === false) {
      await nota(req.s, id, 'Audiencia: no comparecencia', txt(d.resumen) || 'No comparecieron todas las partes.');
      await generarDocumento(req.s, id, 'noComparecencia', `Constancia de No Comparecencia ${caso.numero}`);
      await cerrar(req.s, raw, 'No comparecencia'); msg = 'Constancia de no comparecencia generada y expediente cerrado';
    } else if (d.asistieron === true && d.acuerdo === false) {
      await nota(req.s, id, 'Audiencia: sin acuerdo', txt(d.resumen) || 'Las partes no llegaron a un acuerdo.');
      await generarDocumento(req.s, id, 'noAcuerdo', `Constancia de No Acuerdo ${caso.numero}`);
      await cerrar(req.s, raw, 'No acuerdo'); msg = 'Constancia de no acuerdo generada y expediente cerrado';
    } else if (d.asistieron === true && d.acuerdo === true) {
      if (txt(d.resumen).length < 15) throw bad('Escribe los acuerdos alcanzados');
      await nota(req.s, id, 'Audiencia: acuerdo alcanzado', txt(d.resumen));
      await generarDocumento(req.s, id, 'acta', `Borrador Acta de Conciliación ${caso.numero}`, 'original');
      await moverFase(req.s, raw, 3); msg = 'Borrador del acta generado desde la plantilla';
    } else throw bad('Indica si asistieron todos y si hubo acuerdo');
  } else if (d.accion === 'investigacion' && !conc && f === 2) {
    const ns = await clio.call(req.s, 'GET', 'notes', { query: { matter_id: id, type: 'Matter', fields: 'id,subject' } });
    if (!ns.some((n) => !/entrevista|elegibilidad/i.test(n.subject))) throw bad('Guarda primero el análisis jurídico (Asistente Abu → Guardar análisis en el expediente)');
    if (d.redacta === undefined) throw bad('Indica si se debe redactar un documento legal');
    await nota(req.s, id, 'Decisión de redacción', d.redacta ? 'Se redactará el documento legal respectivo.' : 'Se redactará la asesoría para el solicitante.');
    await moverFase(req.s, raw, 3); msg = 'Análisis jurídico completado';
  } else if (d.accion === 'enviarRevision' && f === 3) {
    // El borrador debe haberse subido (o actualizado con una nueva versión) DESPUÉS de decidir la redacción
    // o de las últimas observaciones del profesor: así no cuentan los recaudos subidos antes.
    const ns = await clio.call(req.s, 'GET', 'notes', { query: { matter_id: id, type: 'Matter', fields: 'id,subject,created_at' } });
    const desde = Math.max(0, ...ns.filter((n) => /decisi[oó]n de redacci[oó]n|observaciones de/i.test(n.subject)).map((n) => Date.parse(n.created_at)));
    const ds = await docs();
    const valido = (x) => !/certificaci[oó]n de ingresos|citaci[oó]n|acuse|oficio|copia del expediente/i.test(x.name) && (!desde || Date.parse(x.updated_at) > desde);
    if (!ds.some(valido)) throw bad(conc ? 'Sube la versión final del acta antes de enviarla a revisión' : 'Sube el borrador antes de enviarlo a revisión');
    await moverFase(req.s, raw, 4); msg = 'Enviado a revisión del profesor';
  } else if (d.accion === 'revision' && f === 4) {
    if (!esSuProfesor(u, caso)) throw (u.rol === 'profesor' ? noAsignado(caso) : bad('Solo el profesor asesor revisa y aprueba'));
    if (d.decision === 'aprobar') { await moverFase(req.s, raw, 5); await nota(req.s, id, `Aprobado y firmado por ${u.nombre}`, txt(d.comentario) || 'Hallazgos aprobados sin observaciones.'); msg = 'Aprobado y firmado'; }
    else if (d.decision === 'observar') { if (!txt(d.comentario)) throw bad('Escribe qué debe corregir el estudiante'); await moverFase(req.s, raw, 3); await nota(req.s, id, `Observaciones de ${u.nombre}`, txt(d.comentario)); msg = 'Correcciones enviadas al estudiante'; }
    else throw bad('Decisión no válida');
  } else if (d.accion === 'cerrar' && f === 5) {
    if (!esSuProfesor(u, caso)) throw (u.rol === 'profesor' ? noAsignado(caso) : bad('Solo el profesor asesor cierra el expediente'));
    if (!C.RESULTADOS_POR_AREA[caso.areaId].includes(d.resultado)) throw bad('Elige un resultado válido para esta área');
    if (!conc && !['verbal', 'escrita'].includes(d.entrega)) throw bad('Indica si la asesoría se entregó de forma verbal o escrita');
    await nota(req.s, id, conc ? 'Archivo del expediente' : 'Entrega de la asesoría', conc ? `Acta firmada y archivada. Resultado: ${d.resultado}.` : `Asesoría entregada de forma ${d.entrega}. Resultado: ${d.resultado}.`);
    await cerrar(req.s, raw, d.resultado); msg = 'Expediente cerrado';
  } else throw bad('Esta acción no corresponde a la fase actual del expediente');
  res.json({ ok: true, mensaje: msg });
}));

// Generar manualmente un documento desde plantilla
api.post('/casos/:id/generar', supervisor, wrap(async (req, res) => {
  const { caso } = await getMatter(req.s, req.params.id);
  if (!C.PLANTILLAS[req.body.plantilla]) throw bad('Plantilla no válida');
  await generarDocumento(req.s, caso.id, req.body.plantilla, `${C.PLANTILLAS[req.body.plantilla].replace('.docx', '')} ${caso.numero}`, req.body.plantilla === 'acta' ? 'original' : 'pdf');
  res.json({ ok: true });
}));

// Citaciones (salidas hacia solicitante y parte convocada)
api.post('/casos/:id/citaciones', wrap(async (req, res) => {
  const caso = await casoCompleto(req.s, req.params.id, req.s.user);
  const audiencia = caso.proceso === 'conciliacion';
  const futuros = caso.audiencias.filter((e) => new Date(e.end_at || e.start_at) > new Date());
  const evento = futuros.find((e) => (audiencia ? /audiencia/i : /entrevista/i).test(e.summary)) || futuros[0];
  if (!evento) throw bad(audiencia ? 'Programa primero la audiencia en la pestaña Calendario' : 'Programa primero la entrevista en la pestaña Calendario');
  const destinatarios = [{ p: caso.solicitante, rol: 'solicitante' }, ...(audiencia ? caso.contrapartes.map((c) => ({ p: c, rol: 'parte convocada' })) : [])];
  for (const { p, rol } of destinatarios) {
    const buf = await DOCS.citacion({ tipo: audiencia ? 'audiencia' : 'entrevista', caso, evento, destinatario: p, rolDestinatario: rol });
    await subirGenerado(req.s, caso.id, `${audiencia ? 'Citación a audiencia' : 'Citación a entrevista inicial'} - ${p.nombre || p.name} ${caso.numero}`, buf);
  }
  res.json({ ok: true, mensaje: `${destinatarios.length === 1 ? 'Citación generada' : `${destinatarios.length} citaciones generadas`} en Documentos` });
}));
// Copia del expediente (para la institución de remisión o para archivo)
api.post('/casos/:id/copia', wrap(async (req, res) => {
  const caso = await casoCompleto(req.s, req.params.id, req.s.user);
  await subirGenerado(req.s, caso.id, `Copia del expediente ${caso.numero}`, await DOCS.copiaExpediente({ caso }));
  res.json({ ok: true });
}));
// Acuse de recibo de la institución de remisión (entrada)
api.post('/casos/:id/acuse', upload.single('archivo'), wrap(async (req, res) => {
  if (!req.file) throw bad('Elige el archivo del acuse de recibo');
  const { caso } = await getMatter(req.s, req.params.id);
  const ext = (req.file.originalname.match(/\.[a-z0-9]+$/i) || [''])[0];
  await clio.uploadDocument(req.s, { matterId: caso.id, name: `Acuse de recibo de la remisión ${caso.numero}${ext}`, buffer: req.file.buffer, contentType: req.file.mimetype });
  await nota(req.s, caso.id, 'Acuse de recibo de la remisión', `La institución acusó recibo de la remisión. ${txt(req.body.detalle)}`.trim());
  res.json({ ok: true });
}));

// ---------- Universidad (Escuela de Derecho) ----------
api.get('/universidad', supervisor, wrap(async (req, res) => {
  const [equipo, ms, ts] = await Promise.all([usuarios(req.s), clio.call(req.s, 'GET', 'matters', { query: { fields: MATTER_FIELDS, limit: 200 } }), clio.call(req.s, 'GET', 'tasks', { query: { fields: 'id,status,assignee{id}', limit: 200 } })]);
  const casos = await Promise.all(ms.map((m) => shapeMatter(req.s, m)));
  res.json(equipo.filter((u) => u.rol !== 'coordinador').map((u) => ({ ...u,
    abiertos: casos.filter((c) => c.estado === 'Open' && (c.estudiante?.id === u.id || c.profesor?.id === u.id)).length,
    cerrados: casos.filter((c) => c.estado !== 'Open' && (c.estudiante?.id === u.id || c.profesor?.id === u.id)).length,
    actividades: ts.filter((t) => t.assignee?.id === u.id && t.status === 'complete').length })));
}));
api.post('/universidad/constancia', supervisor, wrap(async (req, res) => {
  const { estudianteId, desde, hasta, horas } = req.body;
  const equipo = await usuarios(req.s);
  const est = equipo.find((u) => u.id === Number(estudianteId) && u.rol === 'estudiante');
  if (!est) throw bad('Elige un estudiante');
  if (!(Number(horas) > 0)) throw bad('Indica las horas de práctica certificadas');
  if (!desde || !hasta || desde > hasta) throw bad('Indica un período válido');
  const ms = await clio.call(req.s, 'GET', 'matters', { query: { fields: MATTER_FIELDS, limit: 200 } });
  const casos = (await Promise.all(ms.map((m) => shapeMatter(req.s, m)))).filter((c) => c.estudiante?.id === est.id && c.apertura <= hasta && (!c.cierre || c.cierre >= desde));
  const ts = await clio.call(req.s, 'GET', 'tasks', { query: { fields: 'id,status,completed_at,assignee{id}', limit: 200 } });
  const actividades = ts.filter((t) => t.assignee?.id === est.id && t.status === 'complete' && (!t.completed_at || (t.completed_at.slice(0, 10) >= desde && t.completed_at.slice(0, 10) <= hasta))).length;
  const prof = req.s.user.rol === 'profesor' ? req.s.user.nombre : (casos[0]?.profesor?.name || '');
  const buf = await DOCS.constanciaPractica({ estudiante: est.nombre, profesorNombre: prof, desde, hasta, horas: Number(horas), casos, actividades });
  res.setHeader('Content-Type', DOCX);
  res.setHeader('Content-Disposition', `attachment; filename="Constancia de horas de practica - ${est.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '')}.docx"`);
  res.send(buf);
}));

// Abu → Clio: guardar análisis como nota
api.post('/casos/:id/notas', wrap(async (req, res) => {
  const { titulo, texto } = req.body;
  if (!txt(texto)) throw bad('Pega el análisis de Abu antes de guardar');
  res.json(await nota(req.s, req.params.id, (txt(titulo) || 'Análisis con Abu').slice(0, 120), txt(texto)));
}));

// Abu → Clio en un paso: el PDF que entrega Abu se guarda en Documentos y su texto queda como nota del expediente
api.post('/casos/:id/abu-pdf', upload.single('archivo'), wrap(async (req, res) => {
  if (!req.file) throw bad('Elige el PDF que te dio Abu');
  const original = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  if (!/\.pdf$/i.test(original) && req.file.mimetype !== 'application/pdf') throw bad('El archivo de Abu debe ser un PDF');
  const { caso } = await getMatter(req.s, req.params.id);
  if (!puedeVer(req.s.user, caso)) throw bad('Este expediente no está asignado a ti');
  const titulo = (txt(req.body.titulo) || 'Análisis jurídico (Abu)').slice(0, 120);
  let texto = '';
  try { texto = (await require('pdf-parse/lib/pdf-parse.js')(req.file.buffer)).text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); } catch { texto = ''; }
  const nombre = `${titulo.replace(/\s*\(Abu\)$/, '')} (Abu) - ${caso.numero}.pdf`;
  const documento = await clio.uploadDocument(req.s, { matterId: req.params.id, name: nombre, buffer: req.file.buffer, contentType: 'application/pdf' });
  const detalle = (texto ? texto.slice(0, 30000) + (texto.length > 30000 ? '\n[…] Texto completo en el PDF.' : '') : 'El PDF no tiene texto seleccionable.') + `\n\nArchivo en Documentos: ${nombre}`;
  await nota(req.s, req.params.id, titulo, detalle);
  res.json({ documento, nombre, caracteres: texto.length });
}));

// RF-09: documentos con versionado
api.post('/casos/:id/documentos', upload.single('archivo'), wrap(async (req, res) => {
  if (!req.file) throw bad('Elige un archivo');
  let name = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  if (req.body.prefijo === 'ingresos') { const { caso } = await getMatter(req.s, req.params.id); name = `Certificación de ingresos - ${caso.solicitante?.name} ${(name.match(/\.[a-z0-9]+$/i) || [''])[0]}`.replace(' .', '.'); }
  res.json(await clio.uploadDocument(req.s, { matterId: req.params.id, documentId: req.body.documentoId || null, name, buffer: req.file.buffer, contentType: req.file.mimetype }));
}));
api.get('/documentos', wrap(async (req, res) => {
  const [ds, ms] = await Promise.all([
    clio.call(req.s, 'GET', 'documents', { query: { fields: 'id,name,created_at,updated_at,latest_document_version{version_number},matter{id,display_number}', limit: 200, order: 'updated_at(desc)' } }),
    clio.call(req.s, 'GET', 'matters', { query: { fields: 'id,responsible_staff{id}', limit: 200 } }),
  ]);
  const visibles = new Set(ms.filter((m) => req.s.user.rol !== 'estudiante' || m.responsible_staff?.id === req.s.user.id).map((m) => m.id));
  res.json(ds.filter((d) => d.matter && visibles.has(d.matter.id)));
}));
// RNF-03: eliminación con registro de fecha, hora, usuario y motivo (nota de auditoría en el expediente)
api.delete('/documentos/:id', supervisor, wrap(async (req, res) => {
  const motivo = txt(req.body?.motivo);
  if (motivo.length < 5) throw bad('Indica el motivo de la eliminación');
  const d = await clio.call(req.s, 'GET', `documents/${req.params.id}`, { query: { fields: 'id,name,matter{id,display_number},latest_document_version{version_number}' } });
  await clio.call(req.s, 'DELETE', `documents/${d.id}`);
  const ahora = new Date().toLocaleString('es-VE', { timeZone: 'America/Caracas' });
  await nota(req.s, d.matter.id, `Documento eliminado: ${d.name}`, `Eliminado por ${req.s.user.nombre} el ${ahora}. Versión vigente: v${d.latest_document_version?.version_number || 1}. Motivo: ${motivo}. El archivo queda en la papelera de Clio.`);
  res.json({ ok: true });
}));
api.get('/auditoria', wrap(async (req, res) => {
  const [ns, ms] = await Promise.all([
    clio.call(req.s, 'GET', 'notes', { query: { type: 'Matter', fields: 'id,subject,detail,created_at,author{name},matter{id,display_number}', limit: 200 } }),
    clio.call(req.s, 'GET', 'matters', { query: { fields: 'id,responsible_staff{id}', limit: 200 } }),
  ]);
  const visibles = new Set(ms.filter((m) => req.s.user.rol !== 'estudiante' || m.responsible_staff?.id === req.s.user.id).map((m) => m.id));
  res.json(ns.filter((n) => /^Documento eliminado/.test(n.subject) && visibles.has(n.matter?.id)).sort((a, b) => b.created_at.localeCompare(a.created_at)));
}));
api.get('/documentos/:id/versiones', wrap(async (req, res) => {
  res.json(await clio.call(req.s, 'GET', `documents/${req.params.id}/versions`, { query: { fields: 'id,version_number,created_at,creator{name},size' } }));
}));
api.get('/documentos/:id/descargar', wrap(async (req, res) => {
  const url = await clio.downloadUrl(req.s, req.params.id);
  if (!url) throw bad('Descarga no disponible en modo de desarrollo');
  res.redirect(url);
}));

// RF-08 / RF-10: actividades
const TASK_FIELDS = 'id,name,description,priority,due_at,status,completed_at,assignee{id,name},matter{id,display_number}';
api.get('/tareas', wrap(async (req, res) => {
  let ts = await clio.call(req.s, 'GET', 'tasks', { query: { fields: TASK_FIELDS, limit: 200 } });
  if (req.s.user.rol === 'estudiante') ts = ts.filter((t) => t.assignee?.id === req.s.user.id);
  res.json(ts);
}));
api.post('/casos/:id/actividades', wrap(async (req, res) => {
  const d = req.body;
  if (!txt(d.nombre)) throw bad('Escribe el título de la actividad');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha || '') || d.fecha < hoy()) throw bad('La fecha límite debe ser hoy o una fecha futura');
  if (!['high', 'normal', 'low'].includes(d.prioridad || 'normal')) throw bad('Prioridad no válida');
  const asignado = Number(d.asignadoId) || req.s.user.id;
  if (!(await usuarios(req.s)).some((x) => x.id === asignado)) throw bad('Persona asignada no válida');
  res.json(await clio.call(req.s, 'POST', 'tasks', { body: { name: txt(d.nombre), description: txt(d.descripcion), priority: d.prioridad || 'normal', due_at: d.fecha, matter: { id: Number(req.params.id) }, assignee: { id: asignado, type: 'User' } } }));
}));
api.post('/actividades/:id/estado', wrap(async (req, res) => {
  res.json(await clio.call(req.s, 'PATCH', `tasks/${req.params.id}`, { body: { status: req.body.completa ? 'complete' : 'pending' } }));
}));

// RF-08: audiencias y citas
api.get('/agenda', wrap(async (req, res) => {
  const es = await clio.call(req.s, 'GET', 'calendar_entries', { query: { fields: 'id,summary,description,start_at,end_at,location,matter{id,display_number}', limit: 200, from: new Date(Date.now() - 86400000 * 30).toISOString() } });
  let lista = es.sort((a, b) => a.start_at.localeCompare(b.start_at));
  if (req.s.user.rol === 'estudiante') { const mios = new Set((await clio.call(req.s, 'GET', 'matters', { query: { fields: 'id,responsible_staff{id}', limit: 200 } })).filter((m) => m.responsible_staff?.id === req.s.user.id).map((m) => m.id)); lista = lista.filter((e) => mios.has(e.matter?.id)); }
  res.json(lista);
}));
api.post('/casos/:id/audiencias', wrap(async (req, res) => {
  const { titulo, inicio, duracion, lugar, descripcion } = req.body;
  if (!inicio || new Date(inicio + '-04:00') < new Date()) throw bad('La fecha debe ser futura');
  const { caso } = await getMatter(req.s, req.params.id);
  const start = new Date(inicio + '-04:00'), end = new Date(start.getTime() + (Number(duracion) || 60) * 60000);
  res.json(await clio.call(req.s, 'POST', 'calendar_entries', { body: {
    summary: `${txt(titulo) || 'Audiencia'} · ${caso.numero}`, description: txt(descripcion), start_at: start.toISOString(), end_at: end.toISOString(),
    location: txt(lugar), calendar_owner: { id: C.CALENDARIO_CLINICA }, matter: { id: Number(req.params.id) },
  } }));
}));

// RF-12: tiempo promedio de atención por período, área y profesor
async function datosIndicadores(s, desde, hasta) {
  const ms = await clio.call(s, 'GET', 'matters', { query: { fields: MATTER_FIELDS, limit: 200 } });
  const casos = await Promise.all(ms.map((m) => shapeMatter(s, m)));
  const dias = (c) => Math.max(0, Math.round((new Date(c.cierre) - new Date(c.apertura)) / 86400000));
  const cerrados = casos.filter((c) => c.estado === 'Closed' && c.cierre && (!desde || c.cierre >= desde) && (!hasta || c.cierre <= hasta)).map((c) => ({ ...c, dias: dias(c) }));
  const agrupar = (key) => Object.values(cerrados.reduce((acc, c) => { const k = key(c) || 'Sin asignar'; (acc[k] ||= { nombre: k, casos: 0, dias: 0 }); acc[k].casos++; acc[k].dias += c.dias; return acc; }, {})).map((g) => ({ ...g, promedio: +(g.dias / g.casos).toFixed(1) }));
  const abiertos = casos.filter((c) => c.estado === 'Open');
  return {
    desde, hasta, abiertos: abiertos.length, cerrados: cerrados.length, enRevision: abiertos.filter((c) => c.faseActual === 4).length,
    promedioGeneral: cerrados.length ? +(cerrados.reduce((a, c) => a + c.dias, 0) / cerrados.length).toFixed(1) : null,
    porArea: agrupar((c) => c.area), porProfesor: agrupar((c) => c.profesor?.name),
    porResultado: Object.entries(cerrados.reduce((a, c) => ((a[c.resultado || 'Sin resultado'] = (a[c.resultado || 'Sin resultado'] || 0) + 1), a), {})).map(([nombre, n]) => ({ nombre, casos: n })),
    lista: cerrados.map((c) => ({ id: c.id, numero: c.numero, solicitante: c.solicitante?.name, area: c.area, profesor: c.profesor?.name, apertura: c.apertura, cierre: c.cierre, dias: c.dias, resultado: c.resultado })),
  };
}
api.get('/indicadores', supervisor, wrap(async (req, res) => res.json(await datosIndicadores(req.s, req.query.desde, req.query.hasta))));
api.get('/indicadores.csv', supervisor, wrap(async (req, res) => {
  const k = await datosIndicadores(req.s, req.query.desde, req.query.hasta);
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const filas = [['Expediente', 'Solicitante', 'Área', 'Profesor asesor', 'Apertura', 'Cierre', 'Días de atención', 'Resultado'], ...k.lista.map((c) => [c.numero, c.solicitante, c.area, c.profesor, c.apertura, c.cierre, c.dias, c.resultado])];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="indicadores-legallink-${hoy()}.csv"`);
  res.send('﻿' + filas.map((f) => f.map(q).join(';')).join('\r\n'));
}));

api.get('/indicadores.pdf', supervisor, wrap(async (req, res) => {
  const k = await datosIndicadores(req.s, req.query.desde, req.query.hasta);
  const doc = require('./src/reporte').reporteIndicadores(k, { emitidoPor: req.s.user.nombre });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="informe-indicadores-legallink-${hoy()}.pdf"`);
  doc.pipe(res); doc.end();
}));

app.use('/api', api);
app.use(express.static('public', { extensions: ['html'] }));
app.get('*', (req, res) => res.sendFile(__dirname + '/public/index.html'));
app.listen(PORT, () => {
  console.log(`LegalLink en http://${MOCK ? 'localhost' : '127.0.0.1'}:${PORT}${MOCK ? ' (modo de desarrollo, datos de ejemplo)' : ' (conectado a Clio)'}`);
  if (!MOCK && !process.env.CLIO_CLIENT_ID) console.log('ATENCIÓN: falta el archivo .env con CLIO_CLIENT_ID y CLIO_CLIENT_SECRET');
});
