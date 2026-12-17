// LegalLink · interfaz del portal (HTML + JS sin frameworks)
// Sigue los procesos de la Visión (figura 5 Conciliación, figura 6 Asesoría) y las evidencias del SRS.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const main = $('#main');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (n) => `<span class="ms" aria-hidden="true">${n}</span>`;
const fecha = (d) => (d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('es-VE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fechaHora = (d) => (d ? new Date(d).toLocaleString('es-VE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
const sinNum = (s) => String(s || '').replace(/^\d\.\s*/, '');
const iniciales = (n) => String(n || '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
let ME = null, EQUIPO = [];
// Cada vez que se pinta una vista sube VISTA. Una lectura (GET) que responde cuando ya se está mostrando
// otra vista se descarta (VIEJA), para que una respuesta lenta de Clio no pinte encima de la pantalla actual.
let VISTA = 0;
const VIEJA = new Error('');

async function api(path, opts = {}) {
  const o = { method: opts.method || 'GET', headers: {} };
  if (opts.form) o.body = opts.form;
  else if (opts.body) { o.body = JSON.stringify(opts.body); o.headers['Content-Type'] = 'application/json'; }
  const v = VISTA;
  const r = await fetch('/api' + path, o);
  const j = await r.json().catch(() => ({}));
  if (o.method === 'GET' && !opts.libre && v !== VISTA) throw VIEJA;
  if (r.status === 401) { ME = null; render(); throw new Error(j.error || 'Inicia sesión'); }
  if (!r.ok) throw new Error(j.error || 'Algo salió mal. Intenta de nuevo.');
  return j;
}
function toast(msg) {
  const t = $('#toast'); t.innerHTML = icon('check_circle') + esc(msg); t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3500);
}
const showErr = (el, e) => { if (el) el.innerHTML = icon('error') + esc(e.message || e); else alert(e.message || e); };
async function act(btn, errEl, fn) {
  if (btn) btn.disabled = true; if (errEl) errEl.textContent = '';
  try { await fn(); } catch (e) { if (e !== VIEJA) showErr(errEl, e); } finally { if (btn) btn.disabled = false; }
}
// Cambiar de usuario: además de salir del portal, cierra la sesión de Clio en una ventana breve,
// para que al volver a entrar Clio pida el correo y la contraseña de la otra persona
function salirDeClio(destino) {
  if (window.MODO_DEMO || (typeof ME !== 'undefined' && ME?.mock)) { location.href = destino; return; }
  const w = window.open('https://app.clio.com/logout', 'clio_logout', 'width=520,height=640');
  if (!w) { toast('El navegador bloqueó la ventana de Clio: permite ventanas emergentes para este sitio y vuelve a intentar'); return; }
  toast('Cerrando la sesión de Clio…');
  setTimeout(() => { try { w && w.close(); } catch {} location.href = destino; }, 2500);
}
document.addEventListener('click', (ev) => {
  const a = ev.target.closest('[data-salir]'); if (!a) return;
  ev.preventDefault(); salirDeClio(a.dataset.salir);
});
const esSup = () => ME && ME.rol !== 'estudiante';
const rolNombre = { estudiante: 'Estudiante', profesor: 'Profesor asesor', coordinador: 'Coordinación' };
const profesores = () => EQUIPO.filter((u) => u.rol === 'profesor');
const estudiantes = () => EQUIPO.filter((u) => u.rol === 'estudiante');
const opts = (lista, sel, vacio) => (vacio ? `<option value="">${vacio}</option>` : '') + lista.map((x) => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(t)}</option>`; }).join('');
const val = (id) => ($('#' + id)?.value ?? '').trim();
const prioridad = { high: 'Alta', normal: 'Normal', low: 'Baja' };
function vence(t) {
  if (t.status === 'complete') return `<span class="meta">${icon('check')} Hecha${t.completed_at ? ' ' + fecha(t.completed_at.slice(0, 10)) : ''}</span>`;
  if (!t.due_at) return '—';
  const d = diasEntre(hoy(), t.due_at);
  if (d < 0) return `<span class="venc">${icon('warning')} Vencida hace ${-d} d</span>`;
  if (d === 0) return '<span class="hoy">Hoy</span>';
  return fecha(t.due_at);
}

const tipoDoc = (n) => (/ingreso|recaudo|c[eé]dula/i.test(n) ? 'Recaudos y certificaciones' : /^Citaci/i.test(n) ? 'Citaciones' : /acta|constancia/i.test(n) ? 'Actas y constancias' : /remisi|copia del expediente|acuse/i.test(n) ? 'Remisión' : /borrador|informe|asesor/i.test(n) ? 'Borradores y documentos legales' : 'Otros documentos');
// Pasos de cada proceso (Visión, figuras 5 y 6) y quién actúa
const PASOS = {
  asesoria: ['Evaluar la elegibilidad: ¿puede ser atendida?', 'Realizar la entrevista inicial', 'Investigar y elaborar el análisis jurídico', 'Redactar el documento o la asesoría', 'Revisar y validar (profesor)', 'Entregar la asesoría y cerrar (profesor)'],
  conciliacion: ['Verificar la solicitud: ¿puede ser atendida?', 'Programar la audiencia y notificar a la contraparte', 'Realizar la audiencia de conciliación', 'Completar el acta de conciliación', 'Revisar y aprobar el acta (profesor)', 'Archivar y cerrar el expediente (profesor)'],
};
const turnoDe = (c) => (c.estado !== 'Open' ? null : c.faseActual >= 4 ? 'profesor' : 'estudiante');
// El profesor solo ve en «Requieren tu acción» los expedientes que tiene asignados
const esMiProfesor = (c) => ME.rol === 'coordinador' || (ME.rol === 'profesor' && c.profesor?.id === ME.id);
const meToca = (c) => c.estado === 'Open' && (ME.rol === 'coordinador' ? c.faseActual === 0 || c.faseActual >= 4 : turnoDe(c) === ME.rol && (ME.rol !== 'profesor' || esMiProfesor(c)));

// ---------- Enrutador ----------
const routes = [
  [/^#\/?$/, inicio],
  [/^#\/expedientes$/, expedientes],
  [/^#\/expedientes\/nuevo$/, nuevoExpediente],
  [/^#\/caso\/(\d+)\/editar$/, editarExpediente],
  [/^#\/caso\/(\d+)(?:\/(\w+))?$/, detalle],
  [/^#\/contactos$/, contactos],
  [/^#\/contactos\/nuevo$/, () => formContacto()],
  [/^#\/contacto\/(\d+)\/editar$/, (id) => formContacto(id)],
  [/^#\/contacto\/(\d+)$/, contacto],
  [/^#\/documentos$/, documentosGeneral],
  [/^#\/tareas$/, tareas],
  [/^#\/calendario$/, calendario],
  [/^#\/abu(?:\/(\d+))?$/, abu],
  [/^#\/indicadores$/, indicadores],
  [/^#\/universidad$/, universidad],
];
async function render() {
  if (!ME) {
    try { ME = await (await fetch('/api/me')).json(); if (!ME.id) ME = null; } catch { ME = null; }
    if (ME) EQUIPO = await api('/usuarios', { libre: true }).catch(() => []);
  }
  if (!ME) return login();
  $('#solo').innerHTML = ''; $('#shell').hidden = false;
  const h = location.hash || '#/';
  const links = [['#/', 'home', ME.rol === 'estudiante' ? 'Mi día' : 'Bandeja'], ['#/expedientes', 'work', 'Expedientes'], ['#/contactos', 'contacts', 'Contactos'], ['#/documentos', 'folder_open', 'Documentos'], ['#/tareas', 'checklist', 'Tareas'], ['#/calendario', 'calendar_month', 'Calendario'], null, ['#/abu', 'auto_awesome', 'Asistente Abu']];
  if (esSup()) links.push(['#/indicadores', 'monitoring', 'Indicadores'], ['#/universidad', 'school', 'Universidad']);
  const activo = (u) => (u === '#/' ? h === '#/' || h === '#' : u === '#/expedientes' ? h.startsWith('#/expedientes') || h.startsWith('#/caso') : u === '#/contactos' ? h.startsWith('#/contacto') : h.startsWith(u));
  $('#nav').innerHTML = links.map((l) => (l ? `<a href="${l[0]}" ${activo(l[0]) ? 'aria-current="page"' : ''}>${icon(l[1])}<span class="l">${l[2]}</span></a>` : '<hr>')).join('');
  $('#who').innerHTML = `<div>${esc(ME.nombre)}<small>${rolNombre[ME.rol]}</small></div><span class="avatar" aria-hidden="true">${esc(iniciales(ME.nombre))}</span><a class="iconbtn" href="/auth/logout" data-salir="/auth/logout?cambio=1" title="Cerrar sesión o cambiar de usuario" aria-label="Cerrar sesión o cambiar de usuario">${icon('logout')}</a>`;
  main.className = ''; main.onclick = null; main.onchange = null; main.oninput = null; main.onkeydown = null;
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) { ++VISTA; main.innerHTML = '<p class="empty">Cargando…</p>'; try { await fn(...m.slice(1)); } catch (e) { if (e === VIEJA) return; main.innerHTML = `<div class="page"><div class="err">${icon('error')}${esc(e.message)}</div></div>`; } main.scrollTop = 0; main.focus({ preventScroll: true }); return; }
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', render);
// Validación inmediata al salir de un campo con formato (cédula, correo, teléfono)
document.addEventListener('focusout', (ev) => {
  const el = ev.target; if (!el.id) return;
  let msg = '';
  if (/cednum$/.test(el.id) && el.value && !/^\d{6,9}$/.test(el.value.replace(/\D/g, ''))) msg = 'La cédula debe tener entre 6 y 9 dígitos';
  if (/correo$/.test(el.id) && el.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.value)) msg = 'Revisa el correo electrónico';
  if (/telefono$/.test(el.id) && el.value && !/^[+\d\s()-]{7,20}$/.test(el.value)) msg = 'Revisa el número de teléfono';
  el.setAttribute('aria-invalid', msg ? 'true' : 'false');
  let h = el.closest('div')?.querySelector('.hint'); if (!h && msg) { h = document.createElement('div'); h.className = 'hint'; el.closest('div').appendChild(h); }
  if (h) h.textContent = msg;
});
// Al volver a la ventana se recargan los datos (otro usuario pudo avanzar el expediente),
// salvo que haya texto escrito sin guardar
let ultimaVista = Date.now();
// Al abrir el selector de archivos la ventana pierde el foco: al volver NO se refresca la pantalla,
// porque eso reemplazaría el botón de subida y el archivo elegido se perdería
let eligiendoArchivo = false;
document.addEventListener('click', (e) => { if (e.target.matches?.('input[type=file]')) eligiendoArchivo = true; }, true);
document.addEventListener('change', (e) => { if (e.target.matches?.('input[type=file]')) eligiendoArchivo = false; }, true);
window.addEventListener('focus', () => {
  if (eligiendoArchivo) { eligiendoArchivo = false; ultimaVista = Date.now(); return; }
  if (!ME || Date.now() - ultimaVista < 3000) return;
  // No refrescar si la persona dejó algo a medias: texto escrito, una opción marcada o una lista cambiada
  const escrito = $$('#main textarea, #main input:not([type=checkbox]):not([type=radio]):not([type=date]):not([type=search]):not([type=file])').some((x) => x.value && x.value !== x.defaultValue)
    || $$('#main input[type=radio], #main input[type=checkbox]:not([data-a])').some((x) => x.checked !== x.defaultChecked)
    || $$('#main select').some((x) => [...x.options].some((o) => o.selected !== o.defaultSelected));
  if (escrito || $('#main .wizard') || $('#main .abu')) return;
  // Refresca conservando la posición de la página
  const y = main.scrollTop;
  render().then(() => { main.scrollTop = y; });
});
window.addEventListener('blur', () => { ultimaVista = Date.now(); });

function login() {
  $('#shell').hidden = true;
  const err = new URLSearchParams(location.search).get('error');
  $('#solo').innerHTML = `<main class="login"><div class="card">
    <h1 class="logo"><img src="/logo.svg" alt="" width="40" height="40"><span>Legal<b>Link</b></span></h1>
    <p>Tu clínica jurídica, conectada.</p>
    ${new URLSearchParams(location.search).get('cambio') ? `<p class="meta">Sesión cerrada en el portal y en Clio. Ya puede entrar otra persona.</p>` : ''}
    ${err ? `<p class="err" style="justify-content:center">${icon('error')}No se pudo iniciar sesión con Clio. Intenta de nuevo.</p>` : ''}
    <a class="btn" href="/auth/login" style="margin-top:10px">${icon('login')}Iniciar sesión con Clio</a>
    <p style="font-size:13px;margin-top:20px">Usa tu cuenta de Clio Manage de la clínica.</p>
    <p style="font-size:13px"><a href="/auth/login" data-salir="/auth/login">¿Entra otra persona? Iniciar sesión con otra cuenta de Clio</a></p>
    <p style="font-size:13px" id="dev"></p></div></main>`;
  fetch('/estado').then((r) => r.json()).then((e) => {
    window.MODO_DEMO = !!e.mock;
    if (e.mock) $('#dev').innerHTML = 'Modo de desarrollo · entrar como: ' + ['estudiante', 'profesor', 'coordinador'].map((r) => `<a href="/auth/login?como=${r}">${r}</a>`).join(' · ');
  }).catch(() => {});
}
const banner = () => (ME.mock ? `<div class="banner">${icon('info')}Modo de desarrollo: datos de ejemplo, sin conexión a Clio.</div>` : '');
const faseMini = (c) => (c.estado === 'Open' ? `<div class="mini"><span class="b"><i style="width:${((c.faseActual + 1) / c.fases.length) * 100}%"></i></span>${esc(sinNum(c.fases[c.faseActual]))}</div>` : `<span class="pill cerrado">Cerrado</span>`);

// ---------- Inicio: lo que requiere mi acción ----------
async function inicio() {
  const [casos, ts, agenda] = await Promise.all([api('/casos'), api('/tareas'), api('/agenda')]);
  const abiertos = casos.filter((c) => c.estado === 'Open');
  const mios = abiertos.filter(meToca);
  const tsMias = ts.filter((t) => t.status !== 'complete' && (ME.rol !== 'estudiante' || t.assignee?.id === ME.id));
  const vencidas = tsMias.filter((t) => t.due_at && t.due_at < hoy());
  const proximos = agenda.filter((e) => e.start_at >= new Date().toISOString()).slice(0, 5);
  const saludo = new Date().getHours() < 12 ? 'Buenos días' : new Date().getHours() < 19 ? 'Buenas tardes' : 'Buenas noches';
  main.innerHTML = `<div class="page">${banner()}
    <div class="head"><div><h1>${saludo}, ${esc(ME.nombre.split(' ')[0])}</h1><div class="sub">${rolNombre[ME.rol]} · ${mios.length ? `${mios.length} expediente${mios.length > 1 ? 's requieren' : ' requiere'} tu acción` : 'No tienes expedientes pendientes de tu acción'}</div></div>
      <a class="btn" href="#/expedientes/nuevo">${icon('add')}Nuevo expediente</a></div>
    <div class="kpis">
      <a class="card kpi" href="#/expedientes"><b>${abiertos.length}</b><span>${ME.rol === 'estudiante' ? 'Mis expedientes abiertos' : 'Expedientes abiertos'}</span></a>
      <div class="card kpi"><b>${abiertos.filter((c) => c.faseActual === 4).length}</b><span>Esperando revisión del profesor</span></div>
      <a class="card kpi" href="#/tareas"><b class="${vencidas.length ? 'venc' : ''}">${vencidas.length}</b><span>Actividades vencidas</span></a>
      <a class="card kpi" href="#/calendario"><b>${proximos.length}</b><span>Próximas audiencias y citas</span></a></div>
    <div class="cols" style="margin-top:16px"><div class="card"><h2>Requieren tu acción</h2>
      ${mios.length ? `<table><thead><tr><th>Expediente</th><th>Solicitante</th><th>Área</th><th>Siguiente paso</th></tr></thead><tbody>${mios.map((c) => `<tr><td><a href="#/caso/${c.id}">${esc(c.numero)}</a></td><td>${esc(c.solicitante?.name)}</td><td>${esc(c.area)}</td><td class="wrap">${esc(PASOS[c.proceso][c.faseActual])}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Todo al día.</div>'}</div>
    <div class="stack"><div class="card"><h2>Actividades pendientes</h2><ul class="list">${tsMias.slice(0, 6).map((t) => `<li><div class="t">${esc(t.name)}<small>${vence(t)} · <a href="#/caso/${t.matter?.id}/actividades">${esc(t.matter?.display_number || '')}</a></small></div></li>`).join('') || '<li class="meta">Sin actividades pendientes.</li>'}</ul></div>
      <div class="card"><h2>Próximos eventos</h2><ul class="list">${proximos.map((e) => `<li>${icon('event')}<div class="t">${esc(e.summary)}<small>${fechaHora(e.start_at)}${e.location ? ' · ' + esc(e.location) : ''}</small></div></li>`).join('') || '<li class="meta">Sin eventos próximos.</li>'}</ul></div></div></div></div>`;
}

// ---------- Expedientes (RF-07): lista con filtros como en Clio ----------
async function expedientes() {
  const casos = await api('/casos');
  const f = { estado: 'Open', area: '', profesor: '', q: '' };
  const pintar = () => {
    const q = f.q.toLowerCase();
    const lista = casos.filter((c) => (f.estado === 'todos' || c.estado === f.estado) && (!f.area || c.area === f.area) && (!f.profesor || String(c.profesor?.id) === f.profesor)
      && (!q || [c.numero, c.solicitante?.name, c.descripcion, c.estudiante?.name].join(' ').toLowerCase().includes(q)));
    $('#tabla').innerHTML = lista.length ? `<table><thead><tr><th>Expediente</th><th>Solicitante</th><th>Área</th><th>Materia</th><th>Fase</th><th>Profesor asesor</th><th>Estudiante</th><th>Apertura</th><th>Cierre</th></tr></thead><tbody>
      ${lista.map((c) => `<tr><td><a href="#/caso/${c.id}">${esc(c.numero)}</a><div class="desc">${esc(c.descripcion)}</div></td><td>${c.solicitante ? `<a href="#/contacto/${c.solicitante.id}">${esc(c.solicitante.name)}</a>` : '—'}</td><td>${esc(c.area)}</td><td>${esc(c.materia || '—')}</td><td>${faseMini(c)}</td><td>${esc(c.profesor?.name || '—')}</td><td>${esc(c.estudiante?.name || '—')}</td><td>${fecha(c.apertura)}</td><td>${c.cierre ? fecha(c.cierre) : '—'}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">No hay expedientes con estos filtros.</div>';
    $$('[data-e]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.e === f.estado));
  };
  const n = (e) => casos.filter((c) => e === 'todos' || c.estado === e).length;
  main.innerHTML = `<div class="page"><div class="head"><h1>Expedientes</h1><a class="btn" href="#/expedientes/nuevo">${icon('add')}Nuevo expediente</a></div>
    <div class="tablebox"><div class="toolbar"><div class="seg" role="group" aria-label="Estado">${[['Open', 'Abiertos'], ['Closed', 'Cerrados'], ['todos', 'Todos']].map(([k, t]) => `<button data-e="${k}">${t}<span class="n">${n(k)}</span></button>`).join('')}</div>
      <div class="filters"><select id="fa" aria-label="Área">${opts(['Asesoría', 'Conciliación'], '', 'Todas las áreas')}</select><select id="fp" aria-label="Profesor">${opts(profesores().map((p) => [p.id, p.nombre]), '', 'Todos los profesores')}</select>
      <input id="fq" type="search" placeholder="Buscar expedientes" aria-label="Buscar expedientes"><button class="btn sec sm" id="csv">${icon('download')}Exportar</button></div></div><div id="tabla"></div></div></div>`;
  main.onclick = (ev) => {
    const b = ev.target.closest('[data-e]'); if (b) { f.estado = b.dataset.e; pintar(); }
    if (ev.target.closest('#csv')) {
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const filas = [['Expediente', 'Solicitante', 'Área', 'Materia', 'Sede', 'Fase', 'Estado', 'Profesor asesor', 'Estudiante', 'Apertura', 'Cierre', 'Resultado'], ...casos.filter((c) => (f.estado === 'todos' || c.estado === f.estado)).map((c) => [c.numero, c.solicitante?.name, c.area, c.materia, c.sede, sinNum(c.fases[c.faseActual]), c.estado === 'Open' ? 'Abierto' : 'Cerrado', c.profesor?.name, c.estudiante?.name, c.apertura, c.cierre, c.resultado])];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + filas.map((x) => x.map(q).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = `expedientes-${hoy()}.csv`; a.click();
    }
  };
  main.oninput = (ev) => { if (ev.target.id === 'fq') { f.q = ev.target.value; pintar(); } };
  main.onchange = (ev) => { if (ev.target.id === 'fa') f.area = ev.target.value; if (ev.target.id === 'fp') f.profesor = ev.target.value; pintar(); };
  pintar();
}

// ---------- Formulario de contacto (persona) ----------
const ESTADOS = ['Amazonas', 'Anzoátegui', 'Apure', 'Aragua', 'Barinas', 'Bolívar', 'Carabobo', 'Cojedes', 'Delta Amacuro', 'Distrito Capital', 'Falcón', 'Guárico', 'La Guaira', 'Lara', 'Mérida', 'Miranda', 'Monagas', 'Nueva Esparta', 'Portuguesa', 'Sucre', 'Táchira', 'Trujillo', 'Yaracuy', 'Zulia'];
// Formulario de persona: la mayoría de datos se eligen o tienen formato fijo (cédula numérica, teléfono, correo, fecha);
// texto libre solo para nombres y dirección
function camposContacto(p, c = {}, conIngresos = true) {
  const [nac, num] = /^([VE])-?(\d*)$/i.test(c.cedula || '') ? [(c.cedula || 'V')[0].toUpperCase(), (c.cedula || '').replace(/^[VE]-?/i, '')] : ['V', ''];
  return `<div class="grid2">
    <div><label for="${p}nombres">Nombres *</label><input id="${p}nombres" value="${esc(c.nombres)}" autocomplete="off"></div>
    <div><label for="${p}apellidos">Apellidos *</label><input id="${p}apellidos" value="${esc(c.apellidos)}" autocomplete="off"></div>
    <div><label for="${p}cednum">Cédula de identidad *</label><div class="ced"><select id="${p}nac" aria-label="Nacionalidad">${opts([['V', 'V'], ['E', 'E']], nac)}</select><input id="${p}cednum" value="${esc(num)}" inputmode="numeric" pattern="[0-9]*" maxlength="9" placeholder="12345678"></div></div>
    <div><label for="${p}nacimiento">Fecha de nacimiento</label><input id="${p}nacimiento" type="date" value="${esc(c.nacimiento || '')}" max="${hoy()}"></div>
    <div><label for="${p}telefono">Teléfono</label><input id="${p}telefono" type="tel" value="${esc(c.telefono)}" placeholder="+58 412 1234567"></div>
    <div><label for="${p}correo">Correo electrónico</label><input id="${p}correo" type="email" value="${esc(c.correo)}"></div>
    <div><label for="${p}estado">Estado</label><select id="${p}estado">${opts(ESTADOS, c.estado || 'Distrito Capital')}</select></div>
    <div><label for="${p}ciudad">Ciudad</label><input id="${p}ciudad" value="${esc(c.ciudad || 'Caracas')}"></div>
    <div class="full"><label for="${p}direccion">Dirección</label><input id="${p}direccion" value="${esc(c.direccion)}" placeholder="Urbanización, calle, edificio y apartamento"></div>
    ${conIngresos ? `<div class="full"><label for="${p}ingresos">Nivel de ingresos (según certificación) *</label><select id="${p}ingresos">${opts(ME.opciones.ingresos, c.ingresos, 'Elige…')}</select></div>` : ''}</div>`;
}
const leerContacto = (p) => ({ ...Object.fromEntries(['nombres', 'apellidos', 'nacimiento', 'telefono', 'correo', 'direccion', 'ciudad', 'estado', 'ingresos'].map((k) => [k, val(p + k)])), cedula: `${val(p + 'nac') || 'V'}-${val(p + 'cednum').replace(/\D/g, '')}` });
function validarContacto(c, conIngresos) {
  if (!c.nombres || !c.apellidos) return 'Escribe los nombres y los apellidos';
  if (!/^[VE]-?\d{6,9}$/i.test(c.cedula.replace(/\./g, ''))) return 'La cédula debe tener el formato V-12345678';
  if (c.correo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.correo)) return 'El correo no es válido';
  if (conIngresos && !c.ingresos) return 'Indica el nivel de ingresos del solicitante';
  return '';
}

async function contactos() {
  const lista = await api('/contactos');
  let q = '';
  const pintar = () => {
    const l = lista.filter((c) => !q || [c.nombre, c.cedula, c.telefono, c.correo].join(' ').toLowerCase().includes(q));
    $('#tabla').innerHTML = l.length ? `<table><thead><tr><th>Nombre</th><th>Cédula</th><th>Teléfono</th><th>Correo</th><th>Nivel de ingresos</th></tr></thead><tbody>${l.map((c) => `<tr><td><span class="avatar sm">${esc(iniciales(c.nombre))}</span> <a href="#/contacto/${c.id}">${esc(c.nombre)}</a></td><td>${esc(c.cedula || '—')}</td><td>${esc(c.telefono || '—')}</td><td>${esc(c.correo || '—')}</td><td>${esc(c.ingresos || '—')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No hay contactos.</div>';
  };
  main.innerHTML = `<div class="page"><div class="head"><div><h1>Contactos</h1><div class="sub">Solicitantes y contrapartes registrados en Clio.</div></div><a class="btn" href="#/contactos/nuevo">${icon('person_add')}Nuevo contacto</a></div>
    <div class="tablebox"><div class="toolbar"><span class="meta">${lista.length} personas</span><input id="cq" type="search" placeholder="Buscar por nombre, cédula o teléfono" aria-label="Buscar contactos" style="max-width:320px"></div><div id="tabla"></div></div></div>`;
  main.oninput = (ev) => { if (ev.target.id === 'cq') { q = ev.target.value.toLowerCase(); pintar(); } };
  pintar();
}
async function contacto(id) {
  const c = await api('/contactos/' + id);
  main.innerHTML = `<div class="page"><div class="mhead"><span class="avatar">${esc(iniciales(c.nombre))}</span><h1 class="num">${esc(c.nombre)}</h1><a class="btn sec sm" href="#/contacto/${id}/editar">${icon('edit')}Editar</a></div>
    <div class="sub">Cédula ${esc(c.cedula || '—')}</div>
    <div class="cols" style="margin-top:18px"><div class="card"><h2>Expedientes</h2>${c.casos.length ? `<table><thead><tr><th>Expediente</th><th>Área</th><th>Fase</th><th>Apertura</th></tr></thead><tbody>${c.casos.map((x) => `<tr><td><a href="#/caso/${x.id}">${esc(x.numero)}</a><div class="desc">${esc(x.descripcion)}</div></td><td>${esc(x.area)}</td><td>${faseMini(x)}</td><td>${fecha(x.apertura)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Sin expedientes como solicitante.</div>'}
      <a class="btn sec" style="margin-top:12px" href="#/expedientes/nuevo" data-sol="${id}">${icon('add')}Nuevo expediente para esta persona</a></div>
    <div class="card"><h2>Datos de contacto</h2><dl class="one">
      <div><dt>Teléfono</dt><dd>${esc(c.telefono || '—')}</dd></div><div><dt>Correo</dt><dd>${esc(c.correo || '—')}</dd></div>
      <div><dt>Dirección</dt><dd>${esc([c.direccion, c.ciudad, c.estado].filter(Boolean).join(', ') || '—')}</dd></div>
      <div><dt>Fecha de nacimiento</dt><dd>${fecha(c.nacimiento)}</dd></div><div><dt>Nivel de ingresos</dt><dd>${esc(c.ingresos || '—')}</dd></div></dl></div></div></div>`;
  main.onclick = (ev) => { const a = ev.target.closest('[data-sol]'); if (a) sessionStorage.setItem('ll_sol', a.dataset.sol); };
}
async function formContacto(id) {
  const c = id ? await api('/contactos/' + id) : {};
  main.innerHTML = `<div class="page wizard"><h1>${id ? 'Editar contacto' : 'Nuevo contacto'}</h1><div class="sub">Se guarda en Clio (Contactos).</div>
    <div class="card" style="margin-top:16px">${camposContacto('c_', c, true)}<div class="err" id="eC"></div>
    <div class="foot"><a class="btn sec" href="${id ? '#/contacto/' + id : '#/contactos'}">Cancelar</a><button class="btn" id="gC">Guardar contacto</button></div></div></div>`;
  $('#gC').onclick = (ev) => act(ev.currentTarget, $('#eC'), async () => {
    const d = leerContacto('c_'); const e = validarContacto(d, false); if (e) throw new Error(e);
    const r = await api(id ? '/contactos/' + id : '/contactos', { method: id ? 'PATCH' : 'POST', body: d });
    toast('Contacto guardado'); location.hash = '#/contacto/' + (id || r.id);
  });
}

// ---------- Nuevo expediente (RF-05 + RF-06), asistente por pasos ----------
async function nuevoExpediente() {
  const lista = await api('/contactos');
  const pre = sessionStorage.getItem('ll_sol'); sessionStorage.removeItem('ll_sol');
  const d = { area: '', materia: '', sede: ME.opciones.sede[0], apertura: hoy(), descripcion: '', profesorId: '', estudianteId: ME.rol === 'estudiante' ? ME.id : '',
    solicitante: pre ? { id: Number(pre) } : null, solModo: 'existente', solNuevo: {}, contraparte: null, conModo: 'nuevo', conNuevo: {} };
  let paso = 0;
  const conc = () => d.area === 'conciliacion';
  const titulos = () => ['Proceso', 'Solicitante', ...(conc() ? ['Contraparte'] : []), 'Necesidad y responsables', 'Confirmar'];
  const selector = (p, modo, sel, nuevo, conIng) => `<div class="seg" role="group" style="margin-bottom:12px"><button data-modo="${p}:existente" aria-pressed="${modo === 'existente'}">Contacto existente</button><button data-modo="${p}:nuevo" aria-pressed="${modo === 'nuevo'}">Registrar nueva persona</button></div>
    ${modo === 'existente' ? `<label for="${p}busca">Buscar</label><input id="${p}busca" type="search" placeholder="Nombre o cédula">
      <select id="${p}sel" size="7" class="picker" aria-label="Contactos">${lista.map((c) => `<option value="${c.id}" ${sel?.id === c.id ? 'selected' : ''}>${esc(c.nombre)} · ${esc(c.cedula || 'sin cédula')}${c.ingresos ? ' · ' + esc(c.ingresos) : ''}</option>`).join('')}</select>`
    : camposContacto(p, nuevo, conIng)}`;
  const vistas = {
    Proceso: () => `<h2>¿Qué servicio solicita?</h2><div class="opts" role="radiogroup" aria-label="Área">
      <label class="opt"><input type="radio" name="area" value="asesoria" ${d.area === 'asesoria' ? 'checked' : ''}><b>Asesoría</b><small>Orientación legal, análisis de documentos o redacción de un documento.</small></label>
      <label class="opt"><input type="radio" name="area" value="conciliacion" ${d.area === 'conciliacion' ? 'checked' : ''}><b>Conciliación</b><small>Acuerdo entre el solicitante y una contraparte en audiencia.</small></label></div>
      <div class="grid2"><div><label for="materia">Materia *</label><select id="materia">${opts(ME.opciones.materia, d.materia, 'Elige…')}</select></div>
      <div><label for="sede">Sede *</label><select id="sede">${opts(ME.opciones.sede, d.sede)}</select></div>
      <div><label for="apertura">Fecha de apertura *</label><input id="apertura" type="date" value="${d.apertura}" max="${hoy()}"></div></div>`,
    Solicitante: () => `<h2>¿Quién solicita la ayuda?</h2>${selector('s_', d.solModo, d.solicitante, d.solNuevo, true)}`,
    Contraparte: () => `<h2>¿Con quién es el conflicto?</h2><p class="meta">La contraparte será citada a la audiencia de conciliación.</p>${selector('k_', d.conModo, d.contraparte, d.conNuevo, false)}`,
    'Necesidad y responsables': () => `<h2>Necesidad y responsables</h2><label for="descripcion">Describe la necesidad del solicitante *</label><textarea id="descripcion" maxlength="600">${esc(d.descripcion)}</textarea>
      <div class="grid2"><div><label for="profesorId">Profesor asesor *</label><select id="profesorId">${opts(profesores().map((p) => [p.id, p.nombre]), d.profesorId, 'Elige…')}</select></div>
      <div><label for="estudianteId">Estudiante responsable *</label>${ME.rol === 'estudiante' ? `<input value="${esc(ME.nombre)}" disabled>` : `<select id="estudianteId">${opts(estudiantes().map((p) => [p.id, p.nombre]), d.estudianteId, 'Elige…')}</select>`}</div></div>`,
    Confirmar: () => {
      const nom = (sel, modo, nuevo) => (modo === 'existente' ? lista.find((c) => c.id === sel?.id)?.nombre : `${nuevo.nombres} ${nuevo.apellidos} (nuevo)`);
      return `<h2>Revisa antes de crear</h2><dl>
        <div><dt>Área</dt><dd>${conc() ? 'Conciliación' : 'Asesoría'}</dd></div><div><dt>Materia · Sede</dt><dd>${esc(d.materia)} · ${esc(d.sede)}</dd></div>
        <div><dt>Solicitante</dt><dd>${esc(nom(d.solicitante, d.solModo, d.solNuevo))}</dd></div>${conc() ? `<div><dt>Contraparte</dt><dd>${esc(nom(d.contraparte, d.conModo, d.conNuevo))}</dd></div>` : ''}
        <div><dt>Profesor asesor</dt><dd>${esc(EQUIPO.find((u) => String(u.id) === String(d.profesorId))?.nombre)}</dd></div><div><dt>Estudiante</dt><dd>${esc(EQUIPO.find((u) => String(u.id) === String(d.estudianteId))?.nombre)}</dd></div>
        <div><dt>Apertura</dt><dd>${fecha(d.apertura)}</dd></div></dl><p class="meta" style="margin-top:12px">${esc(d.descripcion)}</p>
        <p class="meta">Se crea en Clio el expediente con su número automático (CJ-2026-…), en la fase 1 del proceso.</p>`;
    },
  };
  const guardar = () => {
    const r = $('input[name=area]:checked'); if (r) d.area = r.value;
    for (const k of ['materia', 'sede', 'apertura', 'descripcion', 'profesorId', 'estudianteId']) if ($('#' + k)) d[k] = val(k);
    if ($('#s_sel') && $('#s_sel').value) d.solicitante = { id: Number($('#s_sel').value) };
    if ($('#s_nombres')) d.solNuevo = leerContacto('s_');
    if ($('#k_sel') && $('#k_sel').value) d.contraparte = { id: Number($('#k_sel').value) };
    if ($('#k_nombres')) d.conNuevo = leerContacto('k_');
  };
  const validar = (t) => {
    if (t === 'Proceso') { if (!d.area) return 'Elige asesoría o conciliación'; if (!d.materia) return 'Elige la materia'; }
    if (t === 'Solicitante') { if (d.solModo === 'existente' && !d.solicitante) return 'Elige al solicitante o registra una nueva persona'; if (d.solModo === 'nuevo') return validarContacto(d.solNuevo, true); }
    if (t === 'Contraparte') { if (d.conModo === 'existente' && !d.contraparte) return 'Elige a la contraparte o registra una nueva persona'; if (d.conModo === 'nuevo') return validarContacto(d.conNuevo, false); if (d.conModo === 'existente' && d.solModo === 'existente' && d.contraparte.id === d.solicitante?.id) return 'La contraparte debe ser distinta del solicitante'; }
    if (t === 'Necesidad y responsables') { if (d.descripcion.length < 15) return 'Describe la necesidad en al menos una frase'; if (!d.profesorId) return 'Asigna un profesor asesor'; if (!d.estudianteId) return 'Asigna un estudiante responsable'; }
    return '';
  };
  const pintar = () => {
    const ts = titulos(), t = ts[paso];
    main.innerHTML = `<div class="page wizard"><h1>Nuevo expediente</h1><div class="sub">Paso ${paso + 1} de ${ts.length} · ${t}</div>
      <ol class="stepper">${ts.map((x, i) => `<li class="${i < paso ? 'done' : i === paso ? 'now' : ''}">${esc(x)}</li>`).join('')}</ol>
      <div class="card">${vistas[t]()}<div class="err" id="eW"></div>
      <div class="foot">${paso ? '<button class="btn sec" id="atras">Atrás</button>' : '<a class="btn sec" href="#/expedientes">Cancelar</a>'}<button class="btn" id="sig">${t === 'Confirmar' ? 'Crear expediente' : 'Continuar'}</button></div></div></div>`;
    $('input,select,textarea', $('.card'))?.focus();
  };
  main.onclick = (ev) => {
    const m = ev.target.closest('[data-modo]');
    if (m) { guardar(); const [p, modo] = m.dataset.modo.split(':'); if (p === 's_') d.solModo = modo; else d.conModo = modo; pintar(); return; }
    if (ev.target.id === 'atras') { guardar(); paso--; pintar(); return; }
    if (ev.target.id === 'sig') {
      guardar(); const t = titulos()[paso]; const e = validar(t); if (e) return showErr($('#eW'), e);
      if (t !== 'Confirmar') { paso++; return pintar(); }
      act(ev.target, $('#eW'), async () => {
        const body = { area: d.area, materia: d.materia, sede: d.sede, apertura: d.apertura, descripcion: d.descripcion, profesorId: d.profesorId, estudianteId: d.estudianteId,
          solicitante: d.solModo === 'existente' ? d.solicitante : { nuevo: d.solNuevo } };
        if (conc()) body.contraparte = d.conModo === 'existente' ? d.contraparte : { nuevo: d.conNuevo };
        const r = await api('/casos', { method: 'POST', body }); toast(`Expediente ${r.numero} creado en Clio`); location.hash = '#/caso/' + r.id;
      });
    }
  };
  main.oninput = (ev) => {
    const p = ev.target.id === 's_busca' ? 's_' : ev.target.id === 'k_busca' ? 'k_' : null; if (!p) return;
    const q = ev.target.value.toLowerCase(); $$(`#${p}sel option`).forEach((o) => { o.hidden = !o.textContent.toLowerCase().includes(q); });
  };
  pintar();
}

async function editarExpediente(id) {
  const c = await api('/casos/' + id);
  main.innerHTML = `<div class="page wizard"><h1>Editar ${esc(c.numero)}</h1><div class="sub">Los cambios se guardan en Clio.</div><div class="card" style="margin-top:16px">
    <label for="descripcion">Descripción *</label><textarea id="descripcion">${esc(c.descripcion)}</textarea>
    <div class="grid2"><div><label for="materia">Materia</label><select id="materia">${opts(ME.opciones.materia, c.materia)}</select></div><div><label for="sede">Sede</label><select id="sede">${opts(ME.opciones.sede, c.sede)}</select></div>
    <div><label for="profesorId">Profesor asesor</label><select id="profesorId">${opts(profesores().map((p) => [p.id, p.nombre]), c.profesor?.id)}</select></div>
    <div><label for="estudianteId">Estudiante responsable</label><select id="estudianteId">${opts(estudiantes().map((p) => [p.id, p.nombre]), c.estudiante?.id, 'Sin asignar')}</select></div>
    <div><label for="apertura">Fecha de apertura</label><input id="apertura" type="date" value="${c.apertura}" max="${hoy()}"></div></div>
    <div class="err" id="eE"></div><div class="foot"><a class="btn sec" href="#/caso/${id}">Cancelar</a><button class="btn" id="gE">Guardar cambios</button></div></div></div>`;
  $('#gE').onclick = (ev) => act(ev.currentTarget, $('#eE'), async () => {
    await api('/casos/' + id, { method: 'PATCH', body: { descripcion: val('descripcion'), materia: val('materia'), sede: val('sede'), profesorId: val('profesorId'), estudianteId: val('estudianteId'), apertura: val('apertura') } });
    toast('Expediente actualizado'); location.hash = '#/caso/' + id;
  });
}

// ---------- Detalle del expediente ----------
function confirmaciones(c) {
  const conf = (n) => c.notas.some((x) => x.subject === `Confirmación de asistencia: ${n}`);
  return [[c.solicitante?.nombre, 'solicitante'], ...c.contrapartes.map((p) => [p.name, 'contraparte'])].map(([n, rol]) => `<li class="${conf(n) ? 'ok' : ''}">${icon(conf(n) ? 'check_circle' : 'radio_button_unchecked')} Confirmación de asistencia · ${esc(n)} (${rol === 'solicitante' ? 'solicitante' : 'parte convocada'})${conf(n) ? '' : ` · <button class="btn text" data-a="confirmar" data-parte="${rol}">registrar confirmación</button>`}</li>`).join('');
}
// Lo que llegó de Abu al expediente: PDF en Documentos y notas «(Abu)»
function aportesAbu(c) {
  const ns = c.notas.filter((n) => /\(Abu\)/.test(n.subject)), ds = c.documentos.filter((d) => /\(Abu\)/.test(d.name));
  if (!ns.length && !ds.length) return '';
  return `<div class="abuaportes"><b>${icon('auto_awesome')} Aportes de Abu en este expediente</b><ul>
    ${ds.map((d) => `<li>${icon('picture_as_pdf')}<a href="/api/documentos/${d.id}/descargar" target="_blank" rel="noopener">${esc(d.name)}</a></li>`).join('')}
    ${ns.slice(0, 3).map((n) => `<li>${icon('sticky_note_2')}<span><b>${esc(n.subject)}</b> · ${fechaHora(n.created_at)}<br><span class="meta">${esc((n.detail || '').replace(/\s+/g, ' ').slice(0, 160))}…</span> <a href="#/caso/${c.id}/notas">ver completo</a></span></li>`).join('')}</ul></div>`;
}
function panelPaso(c) {
  const f = c.faseActual, conc = c.proceso === 'conciliacion', sup = esSup();
  if (c.estado !== 'Open') {
    const remitido = /Remitido|no conciliable/i.test(c.resultado || ''), acuse = c.documentos.find((d) => /^Acuse de recibo/i.test(d.name));
    const of = c.documentos.find((d) => /^Oficio de remisión/i.test(d.name)), cp = c.documentos.find((d) => /^Copia del expediente/i.test(d.name));
    return `<div class="callout"><h2>${icon('lock')} Expediente cerrado</h2><p>Resultado: <b>${esc(c.resultado || '—')}</b> · Cierre: ${fecha(c.cierre)} · ${diasEntre(c.apertura, c.cierre || hoy())} días de atención.</p>
      ${remitido ? `<h2 style="margin-top:12px">Remisión a otra institución</h2><ul class="checks">
        <li class="${of ? 'ok' : ''}">${icon(of ? 'check_circle' : 'radio_button_unchecked')} Oficio de remisión ${of ? `· <a href="/api/documentos/${of.id}/descargar" target="_blank" rel="noopener">descargar</a>` : ''}</li>
        <li class="${cp ? 'ok' : ''}">${icon(cp ? 'check_circle' : 'radio_button_unchecked')} Copia del expediente ${cp ? `· <a href="/api/documentos/${cp.id}/descargar" target="_blank" rel="noopener">descargar</a>` : '· <button class="btn text" data-a="copia">generar</button>'}</li>
        <li class="${acuse ? 'ok' : ''}">${icon(acuse ? 'check_circle' : 'radio_button_unchecked')} Acuse de recibo de la institución ${acuse ? '· recibido' : `· <label class="btn text" style="margin:0;display:inline-flex">subir acuse<input type="file" hidden data-a="acuse"></label>`}</li></ul>` : ''}<div class="err" id="eP"></div></div>`;
  }
  const ult = c.notas.find((n) => /^Observaciones de/.test(n.subject));
  const enc = (t) => `<h2>${icon('flag')} Siguiente paso: ${esc(t)}</h2>`;
  const espera = (quien) => `<div class="callout muted"><h2>${icon('hourglass_top')} ${esc(PASOS[c.proceso][f])}</h2><p class="meta">Le corresponde al ${quien}.</p></div>`;
  const si = (n, l1, l2) => `<div class="opts"><label class="opt"><input type="radio" name="${n}" value="si"><b>${l1}</b></label><label class="opt"><input type="radio" name="${n}" value="no"><b>${l2}</b></label></div>`;
  if (f === 0) {
    const s = c.solicitante, cert = c.documentos.find((d) => /ingreso/i.test(d.name));
    return `<div class="callout">${enc(PASOS[c.proceso][0])}
      <ul class="checks"><li class="${cert ? 'ok' : ''}">${icon(cert ? 'check_circle' : 'radio_button_unchecked')} Certificación de ingresos ${cert ? `consignada · ${esc(cert.name)}` : `· <label class="btn text" style="margin:0;display:inline-flex">subir certificación<input type="file" hidden data-a="certIngresos"></label>`}</li>
      <li class="ok">${icon('info')} Nivel de ingresos registrado: <b>${esc(s?.ingresos || 'no registrado')}</b> · Recaudos consignados: <b>${c.documentos.length}</b></li></ul>
      ${si('atendible', 'Sí, puede ser atendida', conc ? 'No: asunto no conciliable' : 'No: remitir a otra institución')}
      <div id="remision" hidden><label for="institucion">Institución a la que se remite *</label><select id="institucion">${opts(['Defensa Pública', 'Ministerio Público', 'Tribunales de Municipio', 'Superintendencia Nacional de Arrendamientos de Vivienda (SUNAVI)', 'Inspectoría del Trabajo', 'Consejo de Protección de Niños, Niñas y Adolescentes'], '', 'Elige…')}</select></div>
      <label for="motivo">Observación o motivo</label><textarea id="motivo" placeholder="Obligatorio si no puede ser atendida"></textarea>
      <p class="meta">Si no puede ser atendida se generan la <b>${conc ? 'Constancia de Asunto No Conciliable' : 'Constancia de Remisión'}</b> (plantilla de Clio), el <b>Oficio de remisión</b> y la <b>Copia del expediente</b> para la institución, y el expediente se cierra.</p>
      <button class="btn" data-a="elegibilidad">Confirmar</button><div class="err" id="eP"></div></div>`;
  }
  if (f === 1 && !conc) {
    const cit = c.documentos.find((d) => /^Citación a entrevista/i.test(d.name)), ev = c.audiencias.find((e) => /entrevista/i.test(e.summary));
    return `<div class="callout">${enc(PASOS.asesoria[1])}<ul class="checks">
      <li class="${ev ? 'ok' : ''}">${icon(ev ? 'check_circle' : 'radio_button_unchecked')} Entrevista agendada ${ev ? '· ' + fechaHora(ev.start_at) : `· <a href="#/caso/${c.id}/calendario">agendar</a>`}</li>
      <li class="${cit ? 'ok' : ''}">${icon(cit ? 'check_circle' : 'radio_button_unchecked')} Citación al solicitante ${cit ? '· generada en Documentos' : '· <button class="btn text" data-a="citaciones">generar citación</button>'}</li></ul>
      <label for="resumen">Resumen de la entrevista</label><textarea id="resumen" placeholder="Hechos relatados, documentos aportados, pretensión del solicitante"></textarea>
      <button class="btn" data-a="entrevista">Registrar entrevista y continuar</button><div class="err" id="eP"></div></div>`;
  }
  if (f === 1 && conc) {
    const aud = c.audiencias.length > 0, not = c.actividades.find((t) => /notific/i.test(t.name)), cits = c.documentos.filter((d) => /^Citación a audiencia/i.test(d.name));
    return `<div class="callout">${enc(PASOS.conciliacion[1])}<ul class="checks">
      <li class="${aud ? 'ok' : ''}">${icon(aud ? 'check_circle' : 'radio_button_unchecked')} Audiencia programada ${aud ? '· ' + fechaHora(c.audiencias[0].start_at) : `· <a href="#/caso/${c.id}/calendario">programar</a>`}</li>
      <li class="${cits.length ? 'ok' : ''}">${icon(cits.length ? 'check_circle' : 'radio_button_unchecked')} Citaciones a la audiencia ${cits.length ? `· ${cits.length} en Documentos` : '· <button class="btn text" data-a="citaciones">generar para ambas partes</button>'}</li>
      <li class="${not?.status === 'complete' ? 'ok' : ''}">${icon(not?.status === 'complete' ? 'check_circle' : 'radio_button_unchecked')} Contraparte notificada ${not ? (not.status === 'complete' ? '' : '· marca la actividad como hecha') : '· <button class="btn text" data-a="crearNotif">crear la actividad «Notificar a la contraparte»</button>'}</li>
      ${confirmaciones(c)}</ul>
      <button class="btn" data-a="programacion">Continuar a la audiencia</button><div class="err" id="eP"></div></div>`;
  }
  if (f === 2 && conc) return `<div class="callout">${enc(PASOS.conciliacion[2])}<ul class="checks">${confirmaciones(c)}</ul>
      <label>¿Asistieron todas las partes?</label>${si('asistieron', 'Sí, asistieron', 'No comparecieron')}
      <label>¿Hubo acuerdo?</label>${si('acuerdo', 'Sí, hubo acuerdo', 'No hubo acuerdo')}
      <label for="resumen">Resumen de la audiencia y acuerdos</label><textarea id="resumen" placeholder="Obligatorio si hubo acuerdo"></textarea>
      <p class="meta">Con acuerdo se genera el <b>borrador del Acta de Conciliación</b> (Word). Sin acuerdo o sin comparecencia se genera la constancia correspondiente y se cierra el expediente.</p>
      <button class="btn" data-a="audiencia">Registrar resultado de la audiencia</button><div class="err" id="eP"></div></div>`;
  if (f === 2 && !conc) {
    const analisis = c.notas.filter((n) => !/entrevista|elegibilidad/i.test(n.subject)).length;
    return `<div class="callout">${enc(PASOS.asesoria[2])}<ul class="checks"><li class="${analisis ? 'ok' : ''}">${icon(analisis ? 'check_circle' : 'radio_button_unchecked')} Análisis jurídico guardado en el expediente (${analisis})</li></ul>${aportesAbu(c)}
      <a class="btn sec" href="#/abu/${c.id}">${icon('auto_awesome')}Investigar con Abu</a>
      <label>¿Debe redactarse un documento legal?</label>${si('redacta', 'Sí: documento legal (carta, contrato, solicitud)', 'No: asesoría para el solicitante')}
      <button class="btn" data-a="investigacion" style="margin-top:12px">Continuar a la redacción</button><div class="err" id="eP"></div></div>`;
  }
  if (f === 3) {
    if (ME.rol === 'profesor') return espera('estudiante');
    return `<div class="callout">${enc(PASOS[c.proceso][3])}${ult ? `<div class="obs"><b>${esc(ult.subject)}:</b> ${esc(ult.detail)}</div>` : ''}
      <p class="meta">${conc ? 'Descarga el borrador del acta en la pestaña Documentos, completa los acuerdos y súbelo como nueva versión.' : 'Pide a Abu un borrador si te ayuda, ajústalo y súbelo en la pestaña Documentos (o como nueva versión).'}</p>${aportesAbu(c)}
      <div class="actions"><a class="btn sec" href="#/caso/${c.id}/documentos">${icon('upload_file')}Ir a Documentos (${c.documentos.length})</a><a class="btn sec" href="#/abu/${c.id}">${icon('auto_awesome')}Abu</a>
      <button class="btn" data-a="enviarRevision">Enviar a revisión del profesor</button></div><div class="err" id="eP"></div></div>`;
  }
  const asignado = `profesor asesor asignado${c.profesor?.name ? ' (' + c.profesor.name + ')' : ''}`;
  if (f === 4) {
    if (!sup || !esMiProfesor(c)) return espera(asignado);
    const doc = [...c.documentos].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))[0];
    return `<div class="callout">${enc(PASOS[c.proceso][4])}<p class="meta">Última versión: ${doc ? `<a href="/api/documentos/${doc.id}/descargar" target="_blank" rel="noopener">${esc(doc.name)}</a> (v${doc.latest_document_version?.version_number || 1})` : 'sin documentos'}.</p>
      <label for="rev">Comentario para el estudiante</label><textarea id="rev" placeholder="Obligatorio si pides correcciones"></textarea>
      <div class="actions"><button class="btn" data-a="aprobar">${icon('verified')}Aprobar y firmar</button><button class="btn sec" data-a="observar">Pedir correcciones</button></div><div class="err" id="eP"></div></div>`;
  }
  if (f === 5) {
    const firma = c.notas.find((n) => /^Aprobado y firmado/.test(n.subject));
    if (!sup || !esMiProfesor(c)) return `<div class="callout muted"><h2>${icon('verified')} Firmado${firma ? ' · ' + esc(firma.subject.replace('Aprobado y firmado por ', '')) : ''}</h2><p class="meta">${esc(PASOS[c.proceso][5])}: le corresponde al profesor asesor.</p></div>`;
    return `<div class="callout">${enc(PASOS[c.proceso][5])}${firma ? `<p class="meta">${icon('verified')} Estado: <b>Firmado</b> por ${esc(firma.subject.replace('Aprobado y firmado por ', ''))} · ${fechaHora(firma.created_at)}</p>` : ''}
      <label for="res">Resultado del caso *</label><select id="res">${opts(ME.resultadosPorArea[c.areaId], conc ? 'Conciliación exitosa (acta)' : '', 'Elige el resultado…')}</select>
      ${conc ? '' : `<label>Forma de entrega *</label>${si('entrega', 'Escrita', 'Verbal')}`}
      <button class="btn" data-a="cerrar" style="margin-top:12px">${icon('lock')}Cerrar expediente</button><div class="err" id="eP"></div></div>`;
  }
  return '';
}

async function detalle(id, tab = 'panel') {
  const c = await api('/casos/' + id);
  const abierto = c.estado === 'Open', f = c.faseActual;
  const pend = c.actividades.filter((t) => t.status !== 'complete').length;
  const tabs = [['panel', 'Panel'], ['actividades', `Actividades (${pend})`], ['documentos', `Documentos (${c.documentos.length})`], ['notas', `Notas (${c.notas.length})`], ['calendario', `Calendario (${c.audiencias.length})`], ['contactos', 'Contactos'], ['historial', 'Historial']];
  const tracker = `<ol class="tracker" aria-label="Fases del expediente">${c.fases.map((n, i) => `<li class="${i < f || !abierto ? 'done' : i === f ? 'now' : ''}" ${i === f && abierto ? 'aria-current="step"' : ''}>${esc(sinNum(n))}</li>`).join('')}</ol>`;
  const s = c.solicitante || {};
  const persona = (p, rolTxt) => `<a class="contact" href="#/contacto/${p.id}"><span class="avatar">${esc(iniciales(p.nombre || p.name))}</span><div>${esc(p.nombre || p.name)}<div class="meta">${rolTxt}${p.cedula ? ' · ' + esc(p.cedula) : ''}</div></div></a>`;

  const actividades = `<div class="card"><h2>Actividades y plazos</h2>${c.actividades.length ? `<table><thead><tr><th><span class="vh">Hecha</span></th><th>Actividad</th><th>Prioridad</th><th>Fecha límite</th><th>Asignada a</th></tr></thead><tbody>${[...c.actividades].sort((a, b) => (a.status === 'complete') - (b.status === 'complete') || (a.due_at || '').localeCompare(b.due_at || '')).map((t) => `<tr>
      <td><input type="checkbox" class="check" data-a="estadoTarea" data-id="${t.id}" ${t.status === 'complete' ? 'checked' : ''} aria-label="Marcar como hecha: ${esc(t.name)}"></td>
      <td class="wrap">${esc(t.name)}${t.description ? `<div class="desc">${esc(t.description)}</div>` : ''}</td><td><span class="chip ${t.priority === 'high' ? 'alta' : ''}">${prioridad[t.priority] || 'Normal'}</span></td><td>${vence(t)}</td><td>${esc(t.assignee?.name || '—')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Sin actividades.</div>'}
    ${abierto ? `<details class="form" ${tab === 'actividades' ? 'open' : ''}><summary>${icon('add')}Nueva actividad</summary>
      <div class="grid2"><div class="full"><label for="tn">Título *</label><input id="tn" maxlength="120"></div><div class="full"><label for="td">Descripción</label><textarea id="td" style="min-height:70px"></textarea></div>
      <div><label for="tp">Prioridad</label><select id="tp">${opts([['normal', 'Normal'], ['high', 'Alta'], ['low', 'Baja']], 'normal')}</select></div><div><label for="tf">Fecha límite *</label><input id="tf" type="date" min="${hoy()}"></div>
      <div><label for="ta">Asignada a</label><select id="ta">${opts(EQUIPO.map((u) => [u.id, u.nombre]), c.estudiante?.id || ME.id)}</select></div></div>
      <button class="btn" data-a="tarea" style="margin-top:12px">Guardar actividad</button><div class="err" id="eT"></div></details>` : ''}</div>`;
  const documentos = `<div class="card"><h2>Documentos<span class="actions">${abierto && esSup() ? `<select id="tpl" aria-label="Plantilla"><option value="">Generar desde plantilla…</option>${c.proceso === 'conciliacion' ? opts([['acta', 'Acta de Conciliación'], ['noAcuerdo', 'Constancia de No Acuerdo'], ['noComparecencia', 'Constancia de No Comparecencia'], ['noConciliable', 'Constancia de Asunto No Conciliable']]) : opts([['remision', 'Constancia de Remisión']])}</select>` : ''}<button class="btn sec sm" data-a="copia">${icon('content_copy')}Copia del expediente</button>${abierto ? `<label class="btn sec sm" style="margin:0;color:var(--texto)">${icon('upload_file')}Subir documento<input type="file" hidden data-a="subir"></label>` : ''}</span></h2>
    ${c.documentos.length ? `<table><thead><tr><th>Nombre</th><th>Versión</th><th>Modificado</th><th><span class="vh">Acciones</span></th></tr></thead><tbody>${c.documentos.map((d) => `<tr><td class="wrap">${icon('description')} ${esc(d.name)}</td><td>v${d.latest_document_version?.version_number || 1}</td><td>${fecha((d.updated_at || '').slice(0, 10))}</td>
      <td style="text-align:right"><button class="btn text" data-a="versiones" data-id="${d.id}">Historial</button><a class="btn text" href="/api/documentos/${d.id}/descargar" target="_blank" rel="noopener">Descargar</a>${abierto ? `<label class="btn text" style="margin:0;display:inline-flex">Nueva versión<input type="file" hidden data-a="version" data-id="${d.id}"></label>` : ''}${esSup() ? `<button class="btn text rojo" data-a="pedirBorrar" data-id="${d.id}">Eliminar</button>` : ''}</td></tr>
      <tr class="vers" id="del${d.id}" hidden><td colspan="4"><div class="confirm"><label for="mot${d.id}">Motivo de la eliminación de «${esc(d.name)}» *</label><div class="row"><input id="mot${d.id}" placeholder="Ej.: documento cargado por error"><button class="btn danger" data-a="borrar" data-id="${d.id}">Eliminar documento</button><button class="btn sec" data-a="pedirBorrar" data-id="${d.id}">Cancelar</button></div><p class="meta">Quedará registrado quién lo eliminó, cuándo y por qué. El archivo pasa a la papelera de Clio.</p></div></td></tr>
      <tr class="vers" id="v${d.id}" hidden><td colspan="4"></td></tr>`).join('')}</tbody></table>` : '<div class="empty">Sin documentos.</div>'}<div class="err" id="eD"></div></div>`;
  const notas = `<div class="card"><h2>Notas y análisis</h2>${abierto ? `<details class="form"><summary>${icon('add')}Nueva nota</summary><label for="nt">Título</label><input id="nt" maxlength="120"><label for="nx">Nota</label><textarea id="nx"></textarea><button class="btn" data-a="nota" style="margin-top:10px">Guardar nota</button><div class="err" id="eN"></div></details>` : ''}
    <ul class="list">${c.notas.length ? c.notas.map((n) => `<li><div class="t"><b>${esc(n.subject)}</b><small>${esc(n.author?.name || '')} · ${fechaHora(n.created_at)}</small>${(n.detail || '').length > 700 ? `<div class="nota">${esc(n.detail.slice(0, 600))}…</div><details class="vermas"><summary>Ver completo (${Math.round(n.detail.length / 1000)} mil caracteres)</summary><div class="nota">${esc(n.detail)}</div></details>` : `<div class="nota">${esc(n.detail)}</div>`}</div></li>`).join('') : '<li class="meta">Sin notas. Usa «Investigar con Abu» y guarda el análisis aquí.</li>'}</ul></div>`;
  const calendario = `<div class="card"><h2>Audiencias y citas</h2><ul class="list">${c.audiencias.length ? c.audiencias.map((e) => `<li>${icon('event')}<div class="t">${esc(e.summary)}<small>${fechaHora(e.start_at)}${e.location ? ' · ' + esc(e.location) : ''}</small>${e.description ? `<div class="desc">${esc(e.description)}</div>` : ''}</div></li>`).join('') : '<li class="meta">Sin eventos programados.</li>'}</ul>
    ${abierto ? `<details class="form" ${tab === 'calendario' ? 'open' : ''}><summary>${icon('add')}Programar audiencia o cita</summary><div class="grid2">
      <div><label for="at">Tipo</label><select id="at">${opts(c.proceso === 'conciliacion' ? ['Audiencia de conciliación', 'Entrevista con el solicitante', 'Firma del acta'] : ['Entrevista inicial', 'Entrega de asesoría', 'Cita de seguimiento'])}</select></div>
      <div><label for="ai">Fecha y hora *</label><input id="ai" type="datetime-local"></div>
      <div><label for="ad">Duración</label><select id="ad">${opts([['30', '30 min'], ['60', '1 hora'], ['90', '1 h 30 min'], ['120', '2 horas']], '60')}</select></div>
      <div><label for="al">Lugar</label><select id="al">${opts([`Sala de conciliación · ${c.sede || 'Sede Caracas'}`, `Cubículo de atención · ${c.sede || 'Sede Caracas'}`, 'Videollamada'])}</select></div>
      <div class="full"><label for="ax">Descripción</label><input id="ax" placeholder="Partes citadas, recaudos a traer…"></div></div>
      <button class="btn" data-a="programar" style="margin-top:12px">Programar en el calendario de la clínica</button><div class="err" id="eAu"></div></details>` : ''}</div>`;
  const contactosTab = `<div class="cols" style="grid-template-columns:1fr 1fr"><div class="card"><h2>Solicitante</h2>${persona(s, 'Cliente')}<dl style="margin-top:12px"><div><dt>Teléfono</dt><dd>${esc(s.telefono || '—')}</dd></div><div><dt>Correo</dt><dd>${esc(s.correo || '—')}</dd></div><div><dt>Dirección</dt><dd>${esc([s.direccion, s.ciudad].filter(Boolean).join(', ') || '—')}</dd></div><div><dt>Nivel de ingresos</dt><dd>${esc(s.ingresos || '—')}</dd></div></dl></div>
    <div class="card"><h2>Contactos relacionados</h2>${c.contrapartes.length ? c.contrapartes.map((p) => persona(p, 'Contraparte')).join('') : '<div class="meta">Sin contraparte (asesoría).</div>'}</div></div>`;
  const detalles = `<div class="card"><h2>Detalles${esMiProfesor(c) && abierto ? `<a class="btn text" href="#/caso/${c.id}/editar">${icon('edit')}Editar</a>` : ''}</h2><dl>
      <div><dt>Profesor asesor</dt><dd>${esc(c.profesor?.name || '—')}</dd></div><div><dt>Estudiante responsable</dt><dd>${esc(c.estudiante?.name || 'Sin asignar')}</dd></div>
      <div><dt>Área</dt><dd>${esc(c.area)}</dd></div><div><dt>Materia</dt><dd>${esc(c.materia || '—')}</dd></div>
      <div><dt>Sede</dt><dd>${esc(c.sede || '—')}</dd></div><div><dt>Apertura</dt><dd>${fecha(c.apertura)}</dd></div>
      ${c.cierre ? `<div><dt>Cierre</dt><dd>${fecha(c.cierre)}</dd></div><div><dt>Resultado</dt><dd>${esc(c.resultado || '—')}</dd></div>` : ''}</dl></div>`;
  const vistas = {
    panel: `<div class="cols"><div class="stack"><div class="card"><h2>Fases del expediente</h2>${tracker}</div>${panelPaso(c)}${detalles}</div>
      <div class="stack"><div class="card"><h2>Contactos</h2>${persona(s, 'Solicitante')}${c.contrapartes.map((p) => persona(p, 'Contraparte')).join('')}</div>
      <div class="card"><h2>Próximas actividades</h2><ul class="list">${c.actividades.filter((t) => t.status !== 'complete').slice(0, 4).map((t) => `<li><div class="t">${esc(t.name)}<small>${vence(t)}</small></div></li>`).join('') || '<li class="meta">Ninguna.</li>'}</ul></div>
      <div class="card"><h2>Calendario</h2><ul class="list">${c.audiencias.map((e) => `<li>${icon('event')}<div class="t">${esc(e.summary)}<small>${fechaHora(e.start_at)}</small></div></li>`).join('') || '<li class="meta">Sin eventos.</li>'}</ul></div></div></div>`,
    actividades, documentos, notas, calendario, contactos: contactosTab,
    historial: (() => {
      const ev = [
        ...c.notas.map((n) => ({ t: n.created_at, i: 'sticky_note_2', txt: n.subject, q: n.author?.name })),
        ...c.documentos.map((d) => ({ t: d.updated_at || d.created_at, i: 'description', txt: `Documento: ${d.name} (v${d.latest_document_version?.version_number || 1})` })),
        ...c.actividades.map((a) => ({ t: (a.completed_at || (a.due_at + 'T08:00:00')), i: a.status === 'complete' ? 'task_alt' : 'pending_actions', txt: `${a.status === 'complete' ? 'Actividad completada' : 'Actividad programada'}: ${a.name}`, q: a.assignee?.name })),
        ...c.audiencias.map((e) => ({ t: e.start_at, i: 'event', txt: e.summary })),
        { t: c.apertura + 'T08:00:00', i: 'create_new_folder', txt: `Expediente abierto (${c.area})` },
        ...(c.cierre ? [{ t: c.cierre + 'T18:00:00', i: 'lock', txt: `Expediente cerrado · ${c.resultado || ''}` }] : []),
      ].filter((x) => x.t).sort((a, b) => b.t.localeCompare(a.t));
      return `<div class="card"><h2>Historial del expediente</h2><ul class="timeline">${ev.map((x) => `<li>${icon(x.i)}<div><div>${esc(x.txt)}</div><div class="meta">${fechaHora(x.t)}${x.q ? ' · ' + esc(x.q) : ''}</div></div></li>`).join('')}</ul></div>`;
    })(),
  };
  main.innerHTML = `<div class="page"><div class="mhead"><h1 class="num">${esc(c.numero)}</h1><span class="pill ${abierto ? '' : 'cerrado'}">${abierto ? 'Abierto' : 'Cerrado'}</span><span class="stagechip">${esc(c.fases[f] || '')}</span>${abierto && f === 5 ? `<span class="pill">${icon('verified')} Firmado</span>` : ''}
      <span class="sp"></span>${abierto ? `<a class="btn sec" href="#/abu/${c.id}">${icon('auto_awesome')}Investigar con Abu</a>` : ''}${esMiProfesor(c) && abierto ? `<a class="btn" href="#/caso/${c.id}/editar">Editar expediente</a>` : ''}</div>
    <div class="sub">${esc(c.descripcion)}</div>
    <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<a role="tab" href="#/caso/${id}/${k}" aria-selected="${k === tab}">${t}</a>`).join('')}</div>
    ${vistas[tab] || vistas.panel}</div>`;

  const reload = (msg) => {
    if (msg) toast(msg);
    const m = location.hash.match(/^#\/caso\/(\d+)(?:\/(\w+))?$/);
    if (!m || m[1] !== String(id)) return; // ya se navegó a otra pantalla
    ++VISTA; detalle(id, m[2] || 'panel').catch((e) => { if (e !== VIEJA) toast(e.message); });
  };
  const radio = (n) => { const r = $(`input[name=${n}]:checked`); return r ? r.value === 'si' : undefined; };
  const paso = (b, body) => act(b, $('#eP'), async () => { const r = await api(`/casos/${id}/paso`, { method: 'POST', body }); reload(r.mensaje); });
  main.onclick = async (ev) => {
    const b = ev.target.closest('[data-a]'); if (!b || b.type === 'file' || b.type === 'checkbox') return;
    const a = b.dataset.a;
    if (a === 'elegibilidad') { const at = radio('atendible'); if (at === undefined) return showErr($('#eP'), 'Indica si puede ser atendida'); paso(b, { accion: a, atendible: at, motivo: val('motivo'), institucion: val('institucion') }); }
    if (a === 'confirmar') paso(b, { accion: 'confirmar', parte: b.dataset.parte });
    if (a === 'citaciones') act(b, $('#eP'), async () => { const r = await api(`/casos/${id}/citaciones`, { method: 'POST' }); reload(r.mensaje); });
    if (a === 'copia') act(b, $('#eP') || $('#eD'), async () => { await api(`/casos/${id}/copia`, { method: 'POST' }); reload('Copia del expediente generada en Documentos'); });
    if (a === 'entrevista') paso(b, { accion: a, resumen: val('resumen') });
    if (a === 'programacion') paso(b, { accion: a });
    if (a === 'audiencia') { const as = radio('asistieron'); if (as === undefined) return showErr($('#eP'), 'Indica si asistieron todas las partes'); const ac = radio('acuerdo'); if (as && ac === undefined) return showErr($('#eP'), 'Indica si hubo acuerdo'); paso(b, { accion: 'audiencia', asistieron: as, acuerdo: as ? ac : undefined, resumen: val('resumen') }); return; }
    if (a === 'investigacion') { const r = radio('redacta'); if (r === undefined) return showErr($('#eP'), 'Indica si se debe redactar un documento legal'); paso(b, { accion: a, redacta: r }); }
    if (a === 'enviarRevision') paso(b, { accion: a });
    if (a === 'aprobar' || a === 'observar') paso(b, { accion: 'revision', decision: a, comentario: val('rev') });
    if (a === 'cerrar') { const res = val('res'); if (!res) return showErr($('#eP'), 'Elige el resultado del caso'); const e = c.proceso === 'asesoria' ? radio('entrega') : true; if (e === undefined) return showErr($('#eP'), 'Indica la forma de entrega'); paso(b, { accion: 'cerrar', resultado: res, entrega: e === true ? 'escrita' : 'verbal' }); }
    if (a === 'crearNotif') act(b, $('#eP'), async () => { const f2 = new Date(Date.now() + 86400000 * 2).toLocaleDateString('en-CA'); await api(`/casos/${id}/actividades`, { method: 'POST', body: { nombre: 'Notificar a la contraparte', descripcion: 'Entregar la citación a la audiencia de conciliación.', prioridad: 'high', fecha: f2, asignadoId: c.estudiante?.id } }); reload('Actividad creada'); });
    if (a === 'tarea') act(b, $('#eT'), async () => { await api(`/casos/${id}/actividades`, { method: 'POST', body: { nombre: val('tn'), descripcion: val('td'), prioridad: val('tp'), fecha: val('tf'), asignadoId: val('ta') } }); reload('Actividad agregada'); });
    if (a === 'nota') act(b, $('#eN'), async () => { if (!val('nx')) throw new Error('Escribe la nota'); await api(`/casos/${id}/notas`, { method: 'POST', body: { titulo: val('nt') || 'Nota', texto: val('nx') } }); reload('Nota guardada'); });
    if (a === 'programar') act(b, $('#eAu'), async () => { if (!val('ai')) throw new Error('Elige la fecha y la hora'); await api(`/casos/${id}/audiencias`, { method: 'POST', body: { titulo: val('at'), inicio: val('ai'), duracion: val('ad'), lugar: val('al'), descripcion: val('ax') } }); reload('Programado en el calendario de la clínica'); });
    if (a === 'pedirBorrar') { const f2 = $('#del' + b.dataset.id); f2.hidden = !f2.hidden; if (!f2.hidden) $('#mot' + b.dataset.id).focus(); return; }
    if (a === 'borrar') act(b, $('#eD'), async () => { await api(`/documentos/${b.dataset.id}`, { method: 'DELETE', body: { motivo: val('mot' + b.dataset.id) } }); reload('Documento eliminado y registrado en el historial'); });
    if (a === 'versiones') {
      const fila = $('#v' + b.dataset.id); fila.hidden = !fila.hidden; if (fila.hidden) return;
      fila.firstElementChild.innerHTML = '<span class="meta">Cargando…</span>';
      const vs = await api(`/documentos/${b.dataset.id}/versiones`).catch(() => []);
      fila.firstElementChild.innerHTML = `<table class="inner"><thead><tr><th>Versión</th><th>Subida por</th><th>Fecha</th><th>Tamaño</th></tr></thead><tbody>${vs.map((v) => `<tr><td>v${v.version_number}</td><td>${esc(v.creator?.name || '—')}</td><td>${fechaHora(v.created_at)}</td><td>${v.size ? Math.round(v.size / 1024) + ' KB' : '—'}</td></tr>`).join('')}</tbody></table>`;
    }
  };
  main.onchange = (ev) => {
    const el = ev.target;
    if (el.name === 'atendible') { const r = $('#remision'); if (r) r.hidden = el.value === 'si'; return; }
    if ((el.dataset.a === 'certIngresos' || el.dataset.a === 'acuse') && el.files[0]) {
      const fd = new FormData(); fd.append('archivo', el.files[0]);
      if (el.dataset.a === 'certIngresos') fd.append('prefijo', 'ingresos');
      act(null, $('#eP'), async () => { await api(el.dataset.a === 'acuse' ? `/casos/${id}/acuse` : `/casos/${id}/documentos`, { method: 'POST', form: fd }); reload(el.dataset.a === 'acuse' ? 'Acuse de recibo registrado' : 'Certificación de ingresos consignada'); });
      return;
    }
    if (el.dataset.a === 'estadoTarea') { act(null, null, async () => { await api(`/actividades/${el.dataset.id}/estado`, { method: 'POST', body: { completa: el.checked } }); reload(el.checked ? 'Actividad completada' : 'Actividad reabierta'); }); return; }
    if (el.id === 'tpl' && el.value) { const p = el.value; el.disabled = true; $('#eD').innerHTML = '<span class="meta">Generando en Clio…</span>'; api(`/casos/${id}/generar`, { method: 'POST', body: { plantilla: p } }).then(() => reload('Documento generado desde la plantilla')).catch((e) => { el.disabled = false; showErr($('#eD'), e); }); return; }
    if (el.type !== 'file' || !el.files[0]) return;
    const fd = new FormData(); fd.append('archivo', el.files[0]);
    if (el.dataset.a === 'version') fd.append('documentoId', el.dataset.id);
    $('#eD').innerHTML = '<span class="meta">Subiendo…</span>';
    api(`/casos/${id}/documentos`, { method: 'POST', form: fd }).then((d) => reload(el.dataset.a === 'version' ? `Versión ${d.latest_document_version?.version_number} guardada` : 'Documento subido')).catch((e) => showErr($('#eD'), e));
  };
}

// ---------- Tareas (RF-08 / RF-10) ----------
async function tareas() {
  const ts = await api('/tareas');
  let sel = 'pend';
  const pintar = () => {
    const l = ts.filter((t) => (sel === 'todas' ? true : sel === 'pend' ? t.status !== 'complete' : t.status === 'complete')).sort((a, b) => (a.due_at || '').localeCompare(b.due_at || ''));
    $('#tabla').innerHTML = l.length ? `<table><thead><tr><th><span class="vh">Hecha</span></th><th>Fecha límite</th><th>Actividad</th><th>Prioridad</th><th>Expediente</th><th>Asignada a</th></tr></thead><tbody>${l.map((t) => `<tr><td><input type="checkbox" class="check" data-id="${t.id}" ${t.status === 'complete' ? 'checked' : ''} aria-label="Marcar como hecha: ${esc(t.name)}"></td><td>${vence(t)}</td><td class="wrap">${esc(t.name)}${t.description ? `<div class="desc">${esc(t.description)}</div>` : ''}</td><td><span class="chip ${t.priority === 'high' ? 'alta' : ''}">${prioridad[t.priority] || 'Normal'}</span></td><td><a href="#/caso/${t.matter?.id}/actividades">${esc(t.matter?.display_number || '')}</a></td><td>${esc(t.assignee?.name || '—')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No hay actividades en esta vista.</div>';
    $$('[data-v]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === sel));
  };
  const n = (k) => ts.filter((t) => (k === 'todas' ? true : k === 'pend' ? t.status !== 'complete' : t.status === 'complete')).length;
  main.innerHTML = `<div class="page"><div class="head"><div><h1>Tareas</h1><div class="sub">${ME.rol === 'estudiante' ? 'Actividades asignadas a ti.' : 'Actividades de todos los expedientes.'} Para crear una, entra al expediente.</div></div></div>
    <div class="tablebox"><div class="toolbar"><div class="seg" role="group">${[['pend', 'Pendientes'], ['hechas', 'Completadas'], ['todas', 'Todas']].map(([k, t]) => `<button data-v="${k}">${t}<span class="n">${n(k)}</span></button>`).join('')}</div></div><div id="tabla"></div></div></div>`;
  main.onclick = (ev) => { const b = ev.target.closest('[data-v]'); if (b) { sel = b.dataset.v; pintar(); } };
  main.onchange = (ev) => { const el = ev.target; if (!el.dataset.id) return; act(null, null, async () => { const t = ts.find((x) => String(x.id) === el.dataset.id); await api(`/actividades/${el.dataset.id}/estado`, { method: 'POST', body: { completa: el.checked } }); t.status = el.checked ? 'complete' : 'pending'; t.completed_at = el.checked ? new Date().toISOString() : null; toast(el.checked ? 'Actividad completada' : 'Actividad reabierta'); pintar(); }); };
  pintar();
}

// ---------- Calendario ----------
async function calendario() {
  const es = await api('/agenda');
  const grupos = es.reduce((acc, e) => { const k = new Date(e.start_at).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' }); (acc[k] ||= []).push(e); return acc; }, {});
  main.innerHTML = `<div class="page"><div class="head"><div><h1>Calendario</h1><div class="sub">Audiencias y citas de la clínica. Para programar una, entra al expediente → Calendario.</div></div></div>
    ${Object.keys(grupos).length ? Object.entries(grupos).map(([d, l]) => `<div class="dia ${d < hoy() ? 'pasado' : ''}"><h2>${new Date(d + 'T12:00:00').toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}${d === hoy() ? ' · Hoy' : ''}</h2>
      ${l.map((e) => `<div class="card evento"><b>${new Date(e.start_at).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' })}</b><div><div>${esc(e.summary)}</div><div class="meta">${esc(e.location || '')}${e.matter ? ` · <a href="#/caso/${e.matter.id}">${esc(e.matter.display_number)}</a>` : ''}</div></div></div>`).join('')}</div>`).join('') : '<div class="card empty">No hay eventos.</div>'}</div>`;
}

// ---------- Abu dentro del portal + puente al expediente ----------
async function abu(casoId) {
  const casos = (await api('/casos')).filter((c) => c.estado === 'Open');
  main.className = 'full';
  const ruta = { consulta: '/consultation/legal-query', documentos: '/consultation/document-analysis' };
  main.innerHTML = `<div class="abu"><iframe id="abuf" title="Asistente legal Abu" src="${ME.abu + ruta.consulta}" allow="microphone; clipboard-write"></iframe>
    <aside aria-label="Panel del asistente Abu"><h1 style="font-size:24px">Asistente Abu</h1><p class="meta">Consulta la normativa venezolana, analiza documentos o redacta borradores. Abu permite hasta 50 consultas al día.</p>
      <div class="seg" role="group" aria-label="Herramienta de Abu"><button data-r="consulta" aria-pressed="true">Consulta y redacción</button><button data-r="documentos" aria-pressed="false">Analizar documento</button></div>
      <label for="caso">Expediente</label><select id="caso">${opts(casos.map((c) => [c.id, `${c.numero} · ${c.solicitante?.name || ''}`]), casoId, 'Elige el expediente…')}</select>
      <div id="okA" class="okA" role="status"></div>
      <div class="puente"><b>1. Entrada</b> · Clio → Abu<button class="btn sec" id="ctx" style="width:100%;justify-content:center;margin-top:6px">${icon('content_copy')}Copiar contexto del caso</button><span class="meta">Pégalo en el chat de Abu.</span></div>
      <div class="puente"><b>2. Salida</b> · Abu → Clio
      <label for="tit">Título</label><select id="tit">${opts(['Análisis jurídico (Abu)', 'Análisis de documento (Abu)', 'Borrador sugerido por Abu', 'Consulta normativa (Abu)'])}</select>
      <label class="zona" id="zonaAbu" for="pdfAbu">${icon('upload_file')}<span><b>Arrastra aquí el PDF que te dio Abu</b><br>o pulsa para elegirlo. Se guarda en Documentos y su texto como nota.</span><input type="file" id="pdfAbu" accept="application/pdf,.pdf" class="vh"></label>
      <button class="btn" id="pegarGuardar" style="width:100%;justify-content:center;margin-top:10px">${icon('content_paste')}Guardar lo que copié de Abu</button>
      <details style="margin-top:10px"><summary class="meta">Pegar o editar la respuesta a mano</summary><label for="txt">Respuesta de Abu</label><textarea id="txt" placeholder="Pega aquí la respuesta de Abu"></textarea>
      <button class="btn sec" id="guardar" style="width:100%;justify-content:center;margin-top:8px">Guardar análisis en el expediente</button></details></div><div class="err" id="eA"></div></aside></div>`;
  main.onclick = (ev) => { const b = ev.target.closest('[data-r]'); if (!b) return; $('#abuf').src = ME.abu + ruta[b.dataset.r]; $$('[data-r]').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
  $('#ctx').addEventListener('click', (ev) => act(ev.currentTarget, $('#eA'), async () => {
    const id = $('#caso').value; if (!id) throw new Error('Elige primero el expediente');
    const c = await api('/casos/' + id);
    const pend = c.actividades.filter((t) => t.status !== 'complete').map((t) => `- ${t.name} (plazo ${t.due_at})`).join('\n') || '- Ninguna';
    const notas = c.notas.filter((n) => /entrevista/i.test(n.subject)).map((n) => n.detail).join('\n') || 'Sin entrevista registrada.';
    const texto = `Actúa como asesor de una clínica jurídica en Venezuela. Analiza este caso con base en la legislación venezolana vigente y cita los artículos aplicables.\n\nExpediente: ${c.numero}\nServicio: ${c.area}\nMateria: ${c.materia || 'no indicada'}\nHechos: ${c.descripcion}\nEntrevista: ${notas}\n${c.contrapartes.length ? `Contraparte: ${c.contrapartes.map((p) => p.name).join(', ')}\n` : ''}Fase actual: ${sinNum(c.fases[c.faseActual])}\nActividades pendientes:\n${pend}\n\nIndica: 1) normas aplicables, 2) derechos y obligaciones de las partes, 3) recomendación para el solicitante.`;
    try { await navigator.clipboard.writeText(texto); toast('Contexto copiado: pégalo en Abu'); }
    catch {
      // Respaldo si el navegador niega el portapapeles: copia desde un cuadro de texto y lo deja visible
      let ta = $('#ctxTexto');
      if (!ta) { ta = document.createElement('textarea'); ta.id = 'ctxTexto'; ta.rows = 6; ta.setAttribute('aria-label', 'Contexto del caso para Abu'); ta.style.width = '100%'; $('#ctx').after(ta); }
      ta.value = texto; ta.focus(); ta.select();
      toast(document.execCommand('copy') ? 'Contexto copiado: pégalo en Abu' : 'Texto seleccionado: cópialo con Ctrl+C y pégalo en Abu');
    }
  }));
  // El título se elige solo según la fase del expediente: en redacción, lo de Abu es un borrador
  const tituloPorFase = () => { const c = casos.find((x) => String(x.id) === $('#caso').value); if (c) $('#tit').value = c.faseActual === 3 ? 'Borrador sugerido por Abu' : 'Análisis jurídico (Abu)'; };
  $('#caso').addEventListener('change', () => { tituloPorFase(); $('#okA').innerHTML = ''; });
  tituloPorFase();
  const listo = (msg) => { const c = casos.find((x) => String(x.id) === $('#caso').value); toast(msg); $('#okA').innerHTML = `${icon('check_circle')}<span>${esc(msg)} en <b>${esc(c?.numero || '')}</b>. <a href="#/caso/${$('#caso').value}">Volver al expediente</a></span>`; };
  // Atajo 1: el PDF de Abu va directo al expediente (Documentos + nota con su texto)
  const subirPdfAbu = (archivo) => act($('#pegarGuardar'), $('#eA'), async () => {
    const id = $('#caso').value; if (!id) throw new Error('Elige el expediente donde guardar el PDF de Abu');
    if (!archivo) return;
    const fd = new FormData(); fd.append('archivo', archivo); fd.append('titulo', val('tit'));
    $('#zonaAbu').classList.add('cargando');
    try { const r = await api(`/casos/${id}/abu-pdf`, { method: 'POST', form: fd }); listo(r.caracteres ? 'PDF de Abu guardado en Documentos y su texto como nota' : 'PDF de Abu guardado en Documentos'); }
    finally { $('#zonaAbu').classList.remove('cargando'); $('#pdfAbu').value = ''; }
  });
  $('#pdfAbu').addEventListener('change', () => subirPdfAbu($('#pdfAbu').files[0]));
  const zona = $('#zonaAbu');
  ['dragenter', 'dragover'].forEach((t) => zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach((t) => zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.remove('sobre'); }));
  zona.addEventListener('drop', (e) => subirPdfAbu(e.dataTransfer.files[0]));
  // Atajo 2: lo que se copió en Abu se guarda con un clic, sin pegarlo a mano
  $('#pegarGuardar').addEventListener('click', (ev) => act(ev.currentTarget, $('#eA'), async () => {
    const id = $('#caso').value; if (!id) throw new Error('Elige el expediente donde guardar el análisis');
    let texto = '';
    try { texto = await navigator.clipboard.readText(); }
    catch { $('details').open = true; $('#txt').focus(); throw new Error('El navegador no dejó leer lo copiado: pégalo aquí abajo con Ctrl+V y pulsa Guardar'); }
    if (!texto.trim()) throw new Error('No hay nada copiado: en Abu, copia la respuesta y vuelve a pulsar');
    await api(`/casos/${id}/notas`, { method: 'POST', body: { titulo: val('tit'), texto } });
    listo('Respuesta de Abu guardada como nota');
  }));
  $('#guardar').addEventListener('click', (ev) => act(ev.currentTarget, $('#eA'), async () => {
    const id = $('#caso').value; if (!id) throw new Error('Elige el expediente donde guardar el análisis');
    await api(`/casos/${id}/notas`, { method: 'POST', body: { titulo: val('tit'), texto: $('#txt').value } });
    $('#txt').value = ''; listo('Análisis guardado como nota');
  }));
}

// ---------- Indicadores (RF-12) ----------
async function indicadores() {
  const ini = `${hoy().slice(0, 4)}-01-01`;
  const cargar = async (desde, hasta) => {
    const k = await api(`/indicadores?desde=${desde}&hasta=${hasta}`);
    const barras = (lista, unidad, campo = 'promedio') => { const max = Math.max(1, ...lista.map((x) => x[campo])); return lista.length ? lista.map((x) => `<div class="b"><span>${esc(x.nombre)}</span><i style="width:${(x[campo] / max) * 100}%"></i><em>${x[campo]} ${x[campo] === 1 && unidad === 'casos' ? 'caso' : unidad}${campo === 'promedio' ? ` · ${x.casos} caso${x.casos > 1 ? 's' : ''}` : ''}</em></div>`).join('') : '<p class="meta">No hay expedientes cerrados en el período.</p>'; };
    $('#res').innerHTML = `<div class="kpis"><div class="card kpi"><b>${k.promedioGeneral ?? '—'}</b><span>Días promedio de atención</span></div><div class="card kpi"><b>${k.cerrados}</b><span>Cerrados en el período</span></div>
      <div class="card kpi"><b>${k.abiertos}</b><span>Abiertos hoy</span></div><div class="card kpi"><b>${k.enRevision}</b><span>Esperando revisión</span></div></div>
      <div class="cols" style="grid-template-columns:1fr 1fr;margin-top:14px"><div class="card bars"><h2>Por área legal</h2>${barras(k.porArea, 'días')}</div><div class="card bars"><h2>Por profesor asesor</h2>${barras(k.porProfesor, 'días')}</div></div>
      <div class="card bars" style="margin-top:14px"><h2>Resultados</h2>${barras(k.porResultado, 'casos', 'casos')}</div>
      <div class="tablebox" style="margin-top:14px"><div class="toolbar"><b>Expedientes cerrados en el período</b><span><a class="btn sec sm" href="/api/indicadores.pdf?desde=${desde}&hasta=${hasta}">${icon('picture_as_pdf')}Descargar informe PDF</a> <a class="btn sec sm" href="/api/indicadores.csv?desde=${desde}&hasta=${hasta}">${icon('download')}Exportar CSV</a></span></div>
      ${k.lista.length ? `<table><thead><tr><th>Expediente</th><th>Solicitante</th><th>Área</th><th>Profesor</th><th>Apertura</th><th>Cierre</th><th>Días</th><th>Resultado</th></tr></thead><tbody>${k.lista.map((c) => `<tr><td><a href="#/caso/${c.id}">${esc(c.numero)}</a></td><td>${esc(c.solicitante)}</td><td>${esc(c.area)}</td><td>${esc(c.profesor || '—')}</td><td>${fecha(c.apertura)}</td><td>${fecha(c.cierre)}</td><td>${c.dias}</td><td>${esc(c.resultado || '—')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Sin datos.</div>'}</div>`;
  };
  main.innerHTML = `<div class="page"><div class="head"><div><h1>Indicadores de la clínica</h1><div class="sub">Tiempo promedio de atención de los expedientes cerrados en un período: días desde la apertura hasta el cierre.</div></div></div>
    <div class="card row" style="margin-bottom:14px"><div><label for="desde">Desde</label><input id="desde" type="date" value="${ini}"></div><div><label for="hasta">Hasta</label><input id="hasta" type="date" value="${hoy()}"></div><button class="btn" id="ap">Aplicar</button></div><div id="res"><p class="empty">Cargando…</p></div></div>`;
  $('#ap').onclick = (ev) => act(ev.currentTarget, null, () => cargar(val('desde'), val('hasta')));
  await cargar(ini, hoy());
}

// ---------- Universidad (Escuela de Derecho): nómina, constancia de horas, informe ----------
async function universidad() {
  const nomina = await api('/universidad');
  const tabla = (rol, titulo) => { const l = nomina.filter((u) => u.rol === rol); return `<div class="card"><h2>${titulo}</h2>${l.length ? `<table><thead><tr><th>Nombre</th><th>Expedientes abiertos</th><th>Cerrados</th><th>Actividades completadas</th></tr></thead><tbody>${l.map((u) => `<tr><td><span class="avatar sm">${esc(iniciales(u.nombre))}</span> ${esc(u.nombre)}</td><td>${u.abiertos}</td><td>${u.cerrados}</td><td>${u.actividades}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Sin registros.</div>'}</div>`; };
  main.innerHTML = `<div class="page"><div class="head"><div><h1>Universidad · Escuela de Derecho</h1><div class="sub">La nómina de estudiantes y profesores viene de los usuarios y grupos de Clio.</div></div></div>
    <div class="cols" style="grid-template-columns:1fr 1fr">${tabla('estudiante', 'Nómina de estudiantes inscritos')}${tabla('profesor', 'Nómina de profesores asesores')}</div>
    <div class="cols" style="grid-template-columns:1fr 1fr;margin-top:14px"><div class="card"><h2>Constancia de horas de práctica</h2>
      <div class="grid2"><div class="full"><label for="ue">Estudiante *</label><select id="ue">${opts(estudiantes().map((u) => [u.id, u.nombre]), '', 'Elige…')}</select></div>
      <div><label for="ud">Desde *</label><input id="ud" type="date" value="${hoy().slice(0, 4)}-01-01"></div><div><label for="uh">Hasta *</label><input id="uh" type="date" value="${hoy()}"></div>
      <div><label for="uhrs">Horas certificadas *</label><input id="uhrs" type="number" min="1" max="2000"></div></div>
      <p class="meta">Incluye los expedientes atendidos y las actividades completadas en el período, tomados de Clio.</p>
      <button class="btn" id="gConst">${icon('download')}Generar constancia (Word)</button><div class="err" id="eU"></div></div>
    <div class="card"><h2>Informe estadístico de gestión</h2><p class="meta">Tiempo promedio de atención por área y por profesor, resultados y lista de expedientes cerrados del período.</p>
      <div class="actions" style="margin-top:12px"><a class="btn sec" href="#/indicadores">${icon('monitoring')}Ver indicadores</a><a class="btn sec" href="/api/indicadores.csv?desde=${hoy().slice(0, 4)}-01-01&hasta=${hoy()}">${icon('download')}Descargar informe (CSV)</a></div>
      <p class="meta" style="margin-top:14px">Fuera del alcance de esta versión: calificaciones de los estudiantes y calendario del período académico (no forman parte de los requerimientos RF-01 a RF-12).</p></div></div></div>`;
  $('#gConst').onclick = (ev) => act(ev.currentTarget, $('#eU'), async () => {
    const r = await fetch('/api/universidad/constancia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estudianteId: val('ue'), desde: val('ud'), hasta: val('uh'), horas: val('uhrs') }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se pudo generar');
    const url = URL.createObjectURL(await r.blob()); const a = document.createElement('a');
    a.href = url; a.download = `Constancia de horas de practica - ${$('#ue').selectedOptions[0].text}.docx`; a.click(); URL.revokeObjectURL(url);
    toast('Constancia generada');
  });
}


// ---------- Documentos (RF-09, RNF-03): todos los documentos de los expedientes ----------
async function documentosGeneral() {
  const [docs, audit] = await Promise.all([api('/documentos'), api('/auditoria')]);
  const f = { tipo: '', q: '' };
  const tipos = ['Recaudos y certificaciones', 'Borradores y documentos legales', 'Actas y constancias', 'Citaciones', 'Remisión', 'Otros documentos'];
  const pintar = () => {
    const l = docs.filter((d) => (!f.tipo || tipoDoc(d.name) === f.tipo) && (!f.q || [d.name, d.matter?.display_number].join(' ').toLowerCase().includes(f.q)));
    $('#tabla').innerHTML = l.length ? `<table><thead><tr><th>Nombre</th><th>Tipo</th><th>Expediente</th><th>Versión</th><th>Última modificación</th><th><span class="vh">Acciones</span></th></tr></thead><tbody>${l.map((d) => `<tr><td class="wrap">${icon(/\.pdf$/i.test(d.name) ? 'picture_as_pdf' : 'description')} ${esc(d.name)}</td><td>${esc(tipoDoc(d.name))}</td><td><a href="#/caso/${d.matter.id}/documentos">${esc(d.matter.display_number)}</a></td><td>v${d.latest_document_version?.version_number || 1}</td><td>${fechaHora(d.updated_at)}</td>
      <td style="text-align:right"><button class="btn text" data-v="${d.id}">Historial</button><a class="btn text" href="/api/documentos/${d.id}/descargar" target="_blank" rel="noopener">Abrir</a></td></tr><tr class="vers" id="v${d.id}" hidden><td colspan="6"></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No hay documentos con estos filtros.</div>';
  };
  main.innerHTML = `<div class="page"><div class="head"><div><h1>Documentos</h1><div class="sub">Todos los documentos de ${ME.rol === 'estudiante' ? 'tus expedientes' : 'los expedientes'}, guardados en Clio con control de versiones. Para subir uno, entra al expediente.</div></div></div>
    <div class="tablebox"><div class="toolbar"><span class="meta">${docs.length} documentos</span><div class="filters"><select id="dt" aria-label="Tipo">${opts(tipos, '', 'Todos los tipos')}</select><input id="dq" type="search" placeholder="Buscar por nombre o expediente" aria-label="Buscar documentos"></div></div><div id="tabla"></div></div>
    <div class="card" style="margin-top:14px"><h2>Registro de auditoría · documentos eliminados</h2><p class="meta" style="margin-bottom:8px">La creación y cada versión quedan en el Historial de cada documento (autor, fecha y hora). Las eliminaciones quedan aquí (RNF-03).</p>
      ${audit.length ? `<table><thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Expediente</th><th>Detalle</th></tr></thead><tbody>${audit.map((n) => `<tr><td>${fechaHora(n.created_at)}</td><td>${esc(n.author?.name || '—')}</td><td><a href="#/caso/${n.matter.id}/historial">${esc(n.matter.display_number)}</a></td><td class="wrap">${esc(n.subject.replace('Documento eliminado: ', ''))}<div class="desc">${esc((n.detail.match(/Motivo: (.*?)\./) || [])[1] || '')}</div></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No se han eliminado documentos.</div>'}</div></div>`;
  main.oninput = (ev) => { if (ev.target.id === 'dq') { f.q = ev.target.value.toLowerCase(); pintar(); } };
  main.onchange = (ev) => { if (ev.target.id === 'dt') { f.tipo = ev.target.value; pintar(); } };
  main.onclick = async (ev) => {
    const b = ev.target.closest('[data-v]'); if (!b) return;
    const fila = $('#v' + b.dataset.v); fila.hidden = !fila.hidden; if (fila.hidden) return;
    fila.firstElementChild.innerHTML = '<span class="meta">Cargando…</span>';
    const vs = await api(`/documentos/${b.dataset.v}/versiones`).catch(() => []);
    fila.firstElementChild.innerHTML = `<table class="inner"><thead><tr><th>Versión</th><th>Subida por</th><th>Fecha</th><th>Tamaño</th></tr></thead><tbody>${vs.map((v) => `<tr><td>v${v.version_number}</td><td>${esc(v.creator?.name || '—')}</td><td>${fechaHora(v.created_at)}</td><td>${v.size ? Math.round(v.size / 1024) + ' KB' : '—'}</td></tr>`).join('')}</tbody></table>`;
  };
  pintar();
}

// ---------- Avisos en tiempo real desde Clio (webhooks) ----------
let AVISOS = [], ultimoAviso = 0, sinLeer = 0, avisosActivos = false;
async function revisarAvisos() {
  if (!ME) return;
  try {
    const r = await api('/avisos?desde=' + ultimoAviso, { libre: true }); avisosActivos = r.activos;
    if (r.avisos.length) {
      if (ultimoAviso) { sinLeer += r.avisos.length; toast('Clio: ' + r.avisos[0].texto); }
      AVISOS = [...r.avisos, ...AVISOS].slice(0, 30); ultimoAviso = AVISOS[0].id;
    }
    $('#badge').hidden = !sinLeer; $('#badge').textContent = sinLeer;
  } catch {}
}
setInterval(revisarAvisos, 15000);
document.addEventListener('click', (ev) => {
  const p = $('#panelAvisos');
  if (ev.target.closest('#campana')) {
    p.hidden = !p.hidden; $('#campana').setAttribute('aria-expanded', !p.hidden); sinLeer = 0; $('#badge').hidden = true;
    p.innerHTML = `<h3>Avisos de Clio</h3>${AVISOS.length ? `<ul class="list">${AVISOS.map((a) => `<li>${icon(a.modelo === 'document' ? 'description' : a.modelo === 'task' ? 'checklist' : 'work')}<div class="t">${a.matterId ? `<a href="#/caso/${a.matterId}">${esc(a.texto)}</a>` : esc(a.texto)}<small>${fechaHora(a.t)}${a.verificado ? ' · firma verificada' : ''}</small></div></li>`).join('')}</ul>` : `<p class="meta">${avisosActivos ? 'Sin avisos todavía. Cuando algo cambie en Clio aparecerá aquí.' : 'Los avisos en tiempo real se activan cuando el portal está publicado (webhooks de Clio).'}</p>`}`;
  } else if (!ev.target.closest('#panelAvisos')) p.hidden = true;
});
setTimeout(revisarAvisos, 1500);

render();
