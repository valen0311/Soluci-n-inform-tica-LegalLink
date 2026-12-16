// LegalLink · interfaz del portal (HTML + JS sin frameworks)
const $ = (s, el = document) => el.querySelector(s);
const main = $('#main');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (n) => `<span class="ms" aria-hidden="true">${n}</span>`;
const fecha = (d) => (d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('es-VE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fechaHora = (d) => new Date(d).toLocaleString('es-VE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
let ME = null;

async function api(path, opts = {}) {
  const o = { method: opts.method || 'GET', headers: {} };
  if (opts.form) o.body = opts.form;
  else if (opts.body) { o.body = JSON.stringify(opts.body); o.headers['Content-Type'] = 'application/json'; }
  const r = await fetch('/api' + path, o);
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { ME = null; render(); throw new Error(j.error); }
  if (!r.ok) throw new Error(j.error || 'Algo salió mal. Intenta de nuevo.');
  return j;
}
function toast(msg) {
  const t = $('#toast'); t.innerHTML = icon('check_circle') + esc(msg); t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200);
}
const showErr = (el, e) => { el.innerHTML = icon('error') + esc(e.message || e); };
async function act(btn, errEl, fn) {
  btn.disabled = true; if (errEl) errEl.textContent = '';
  try { await fn(); } catch (e) { if (errEl) showErr(errEl, e); else alert(e.message); } finally { btn.disabled = false; }
}
const esProfesor = () => ME && ME.rol !== 'estudiante';
const rolNombre = { estudiante: 'Estudiante', profesor: 'Profesor asesor', coordinador: 'Coordinación' };

// ---------- Enrutador ----------
const routes = [
  [/^#\/?$/, inicio],
  [/^#\/caso\/(\d+)(?:\/(\w+))?$/, detalle],
  [/^#\/nuevo$/, nuevo],
  [/^#\/abu(?:\/(\d+))?$/, abu],
  [/^#\/indicadores$/, indicadores],
];
async function render() {
  if (!ME) {
    try { ME = await (await fetch('/api/me')).json(); if (!ME.id) ME = null; } catch { ME = null; }
  }
  if (!ME) return login();
  $('#solo').innerHTML = ''; $('#shell').hidden = false;
  const h = location.hash || '#/';
  const links = [['#/', 'home', esProfesor() ? 'Bandeja' : 'Mis casos'], ['#/nuevo', 'person_add', 'Registrar solicitante'], ['#/abu', 'auto_awesome', 'Asistente Abu']];
  if (esProfesor()) links.push(['#/indicadores', 'monitoring', 'Indicadores']);
  const activo = (u) => (u === '#/' ? h === '#/' || h === '#' || h.startsWith('#/caso') : h.startsWith(u));
  $('#nav').innerHTML = links.map(([u, i, t], k) => `${k === 2 ? '<hr>' : ''}<a href="${u}" ${activo(u) ? 'aria-current="page"' : ''}>${icon(i)}<span class="l">${t}</span></a>`).join('');
  const ini = ME.nombre.split(' ').map((p) => p[0]).slice(0, 2).join('');
  $('#who').innerHTML = `<div>${esc(ME.nombre)}<small>${rolNombre[ME.rol]}</small></div><span class="avatar" aria-hidden="true">${esc(ini)}</span><a class="iconbtn" href="/auth/logout" title="Cerrar sesión" aria-label="Cerrar sesión">${icon('logout')}</a>`;
  main.className = ''; main.onclick = null; main.onchange = null; main.onkeydown = null;
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) { main.innerHTML = '<p class="empty">Cargando…</p>'; try { await fn(...m.slice(1)); } catch (e) { main.innerHTML = `<div class="err">${icon('error')}${esc(e.message)}</div>`; } main.focus({ preventScroll: true }); return; }
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', render);

function login() {
  $('#shell').hidden = true;
  const err = new URLSearchParams(location.search).get('error');
  $('#solo').innerHTML = `<div class="login"><div class="card">
    <div class="logo"><img src="/logo.svg" alt="" width="40" height="40"><span>Legal<b>Link</b></span></div>
    <p>Tu clínica jurídica, conectada.</p>
    ${err ? `<p class="err" style="justify-content:center">${icon('error')}No se pudo iniciar sesión con Clio. Intenta de nuevo.</p>` : ''}
    <a class="btn" href="/auth/login" style="margin-top:10px">${icon('login')}Iniciar sesión con Clio</a>
    <p style="font-size:13px;margin-top:20px">Usa la misma cuenta de Clio Manage de la clínica.</p>
    <p style="font-size:13px" id="dev"></p></div></div>`;
  fetch('/estado').then((r) => r.json()).then((e) => {
    if (e.mock) $('#dev').innerHTML = 'Modo de desarrollo · entrar como: ' + ['estudiante', 'profesor', 'coordinador'].map((r) => `<a href="/auth/login?como=${r}">${r}</a>`).join(' · ');
  }).catch(() => {});
}

// ---------- Inicio: lista de expedientes en tabla, como en Clio ----------
const sinNum = (s) => String(s || '').replace(/^\d\.\s*/, '');
function tabla(casos) {
  if (!casos.length) return '<div class="empty">No hay expedientes en esta vista.</div>';
  return `<table><thead><tr><th>Expediente</th><th>Solicitante</th><th>Área</th><th>Materia</th><th>Fase</th><th>${esProfesor() ? 'Estudiante' : 'Profesor'}</th><th>Apertura</th></tr></thead><tbody>
    ${casos.map((c) => `<tr><td><a href="#/caso/${c.id}">${esc(c.numero)}</a><div class="desc">${esc(c.descripcion)}</div></td><td>${esc(c.solicitante)}</td><td>${esc(c.area)}</td><td>${esc(c.materia || '—')}</td>
      <td>${c.estado === 'Open' ? `<div class="mini"><span class="b"><i style="width:${((c.faseActual + 1) / c.fases.length) * 100}%"></i></span>${esc(sinNum(c.fases[c.faseActual]))}</div>` : '<span class="pill cerrado">Cerrado</span>'}</td>
      <td>${esc((esProfesor() ? c.estudiante?.name : c.profesor?.name) || '—')}</td><td>${fecha(c.apertura)}</td></tr>`).join('')}</tbody></table>`;
}
async function inicio() {
  const casos = await api('/casos');
  const abiertos = casos.filter((c) => c.estado === 'Open'), cerrados = casos.filter((c) => c.estado !== 'Open');
  const vistas = esProfesor()
    ? [['revision', 'Por revisar', abiertos.filter((c) => c.faseActual === 4)], ['cierre', 'Listos para cerrar', abiertos.filter((c) => c.faseActual === c.fases.length - 1)], ['abiertos', 'Abiertos', abiertos], ['cerrados', 'Cerrados', cerrados], ['todos', 'Todos', casos]]
    : [['abiertos', 'Abiertos', abiertos], ['cerrados', 'Cerrados', cerrados], ['todos', 'Todos', casos]];
  let sel = vistas.find((v) => v[2].length)?.[0] || vistas[0][0];
  const pend = esProfesor() ? vistas[0][2].length : 0;
  const pintar = () => {
    const v = vistas.find((x) => x[0] === sel);
    main.innerHTML = `<div class="page">${ME.mock ? `<div class="banner">${icon('info')}Modo de desarrollo: datos de ejemplo, sin conexión a Clio.</div>` : ''}
      <div class="head"><div><h1>${ME.rol === 'coordinador' ? 'Bandeja de coordinación' : esProfesor() ? 'Bandeja del profesor' : 'Mis casos'}</h1><div class="sub">${esProfesor() ? (pend ? `Tienes ${pend} borrador${pend > 1 ? 'es' : ''} esperando tu revisión.` : 'No hay borradores esperando revisión.') : `Hola, ${esc(ME.nombre.split(' ')[0])}. Estos son los expedientes que tienes asignados.`}</div></div>
      <a class="btn" href="#/nuevo">Registrar solicitante</a></div>
      <div class="tablebox"><div class="toolbar"><div class="seg" role="group" aria-label="Filtrar expedientes">${vistas.map(([k, t, l]) => `<button data-v="${k}" aria-pressed="${k === sel}">${t}<span class="n">${l.length}</span></button>`).join('')}</div></div>
      ${tabla(v[2])}</div></div>`;
  };
  main.onclick = (ev) => { const b = ev.target.closest('[data-v]'); if (b) { sel = b.dataset.v; pintar(); } };
  pintar();
}

// ---------- Detalle del expediente: encabezado y pestañas, como en Clio ----------
async function detalle(id, tab = 'panel') {
  const c = await api('/casos/' + id);
  const abierto = c.estado === 'Open', f = c.faseActual, ultima = c.fases.length - 1;
  const venc = (t) => t.status !== 'complete' && t.due_at && t.due_at < hoy();
  const pendientes = c.actividades.filter((t) => t.status !== 'complete').length;
  const tabs = [['panel', 'Panel'], ['actividades', `Actividades (${pendientes})`], ['documentos', `Documentos (${c.documentos.length})`], ['notas', `Notas (${c.notas.length})`], ['calendario', `Calendario (${c.audiencias.length})`]];

  const tracker = `<ol class="tracker" aria-label="Fases del expediente">${c.fases.map((n, i) => `<li class="${i < f || !abierto ? 'done' : i === f ? 'now' : ''}" ${i === f ? 'aria-current="step"' : ''}>${esc(sinNum(n))}</li>`).join('')}</ol>`;
  let acciones = '';
  if (abierto) {
    if (f < 4) acciones += `<button class="btn" data-a="avanzar">${f === 3 ? 'Enviar a revisión del profesor' : 'Pasar a: ' + esc(sinNum(c.fases[f + 1]))}</button>`;
    if (f === 4 && !esProfesor()) acciones += `<span class="meta">${icon('hourglass_top')} Esperando la revisión del profesor</span>`;
    acciones += `<a class="btn sec" href="#/abu/${c.id}">${icon('auto_awesome')}Investigar con Abu</a>`;
  }
  let profe = '';
  if (esProfesor() && abierto && f === 4) profe = `<div class="callout"><h2>Revisar borrador</h2><div class="meta">Revisa la última versión en la pestaña Documentos y decide.</div>
      <label for="rev">Comentario para el estudiante</label><textarea id="rev" placeholder="Obligatorio si pides correcciones"></textarea>
      <div class="actions" style="margin-top:10px"><button class="btn" data-a="aprobar">Aprobar</button><button class="btn sec" data-a="observar">Pedir correcciones</button></div><div class="err" id="eRev"></div></div>`;
  if (esProfesor() && abierto && f === ultima) profe = `<div class="callout"><h2>Cerrar expediente</h2>
      <label for="res">Resultado del caso</label><select id="res"><option value="">Elige el resultado…</option>${ME.resultadosPorArea[c.areaId].map((r) => `<option>${esc(r)}</option>`).join('')}</select>
      <div class="actions" style="margin-top:10px"><button class="btn" data-a="cerrar">Cerrar expediente</button></div><div class="err" id="eCer"></div></div>`;

  const actividades = `<div class="card"><h2>Actividades y plazos</h2><ul class="list">${c.actividades.length ? c.actividades.map((t) => `<li>
      <input type="checkbox" class="check" data-a="completar" data-id="${t.id}" ${t.status === 'complete' ? 'checked disabled' : ''} aria-label="Marcar como hecha: ${esc(t.name)}">
      <div class="t">${esc(t.name)}<small class="${venc(t) ? 'venc' : ''}">${venc(t) ? icon('warning') + ' Vencida · ' : ''}${t.status === 'complete' ? 'Hecha' : 'Plazo: ' + fecha(t.due_at)} · ${esc(t.assignee?.name || '')}</small></div></li>`).join('') : '<li class="meta">Sin actividades.</li>'}</ul>
    ${abierto ? `<details class="form"><summary>${icon('add')}Nueva actividad</summary><div class="row"><div><label for="tn">Actividad</label><input id="tn" maxlength="120"></div><div style="flex:0 0 170px"><label for="tf">Plazo</label><input id="tf" type="date" min="${hoy()}"></div><button class="btn" data-a="tarea">Agregar</button></div><div class="err" id="eT"></div></details>` : ''}</div>`;
  const documentos = `<div class="card"><h2>Documentos${abierto ? `<label class="btn sec sm" style="margin:0;color:var(--texto)">${icon('upload_file')}Subir documento<input type="file" hidden data-a="subir"></label>` : ''}</h2>
    ${c.documentos.length ? `<table><thead><tr><th>Nombre</th><th>Versión</th><th>Modificado</th><th></th></tr></thead><tbody>${c.documentos.map((d) => `<tr><td>${icon('description')} ${esc(d.name)}</td><td>${d.latest_document_version?.version_number || 1}</td><td>${fecha(d.updated_at)}</td>
      <td style="text-align:right;white-space:nowrap"><a class="btn text" href="/api/documentos/${d.id}/descargar" target="_blank" rel="noopener">Descargar</a>${abierto ? `<label class="btn text" style="margin:0;display:inline-flex">Nueva versión<input type="file" hidden data-a="version" data-id="${d.id}"></label>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Sin documentos.</div>'}<div class="err" id="eD"></div></div>`;
  const notas = `<div class="card"><h2>Notas y análisis</h2><ul class="list">${c.notas.length ? c.notas.map((n) => `<li><div class="t"><b>${esc(n.subject)}</b><small>${esc(n.author?.name || '')} · ${fechaHora(n.created_at)}</small><div class="nota">${esc(n.detail)}</div></div></li>`).join('') : '<li class="meta">Sin notas. Usa “Investigar con Abu” y guarda el análisis aquí.</li>'}</ul></div>`;
  const calendario = `<div class="card"><h2>Audiencias y citas</h2><ul class="list">${c.audiencias.length ? c.audiencias.map((e) => `<li>${icon('event')}<div class="t">${esc(e.summary)}<small>${fechaHora(e.start_at)}${e.location ? ' · ' + esc(e.location) : ''}</small></div></li>`).join('') : '<li class="meta">Sin audiencias programadas.</li>'}</ul>
    ${esProfesor() && abierto ? `<details class="form"><summary>${icon('add')}Programar audiencia</summary><div class="row"><div><label for="ai">Fecha y hora</label><input id="ai" type="datetime-local"></div><div><label for="al">Lugar</label><select id="al"><option>Sala de conciliación · Sede Caracas</option><option>Sala de conciliación · Sede Guayana</option><option>Videollamada</option></select></div><button class="btn" data-a="audiencia">Programar</button></div><div class="err" id="eAu"></div></details>` : ''}</div>`;
  const detalles = `<div class="card"><h2>Detalles</h2><dl>
      <div><dt>Profesor responsable</dt><dd><a>${esc(c.profesor?.name || '—')}</a></dd></div><div><dt>Estudiante responsable</dt><dd><a>${esc(c.estudiante?.name || 'Sin asignar')}</a></dd></div>
      <div><dt>Área</dt><dd>${esc(c.area)}</dd></div><div><dt>Materia</dt><dd>${esc(c.materia || '—')}</dd></div>
      <div><dt>Sede</dt><dd>${esc(c.sede || '—')}</dd></div><div><dt>Apertura</dt><dd>${fecha(c.apertura)}</dd></div>
      ${c.cierre ? `<div><dt>Cierre</dt><dd>${fecha(c.cierre)}</dd></div><div><dt>Resultado</dt><dd>${esc(c.resultado || '—')}</dd></div>` : ''}</dl>
    ${esProfesor() && abierto ? `<details class="form"><summary>${icon('swap_horiz')}Asignar estudiante</summary><div class="row"><select id="est" aria-label="Estudiante"><option value="">Cargando…</option></select><button class="btn" data-a="asignar">Asignar</button></div><div class="err" id="eAs"></div></details>` : ''}</div>`;
  const contactos = `<div class="card"><h2>Contactos</h2><div class="meta" style="margin-bottom:6px">Solicitante</div><div class="contact"><span class="avatar">${esc(c.solicitante.split(' ').map((p) => p[0]).slice(0, 2).join(''))}</span><div>${esc(c.solicitante)}<div class="meta">Cliente</div></div></div></div>`;

  const vistas = {
    panel: `<div class="cols"><div class="stack"><div class="card"><h2>Fases del expediente</h2>${tracker}${acciones ? `<div class="actions" style="margin-top:20px">${acciones}</div>` : ''}<div class="err" id="eAv"></div></div>${detalles}${actividades}</div><div class="stack">${profe}${contactos}${calendario}</div></div>`,
    actividades, documentos, notas, calendario,
  };
  main.innerHTML = `<div class="page"><div class="mhead"><span class="num">${esc(c.numero)}</span><span class="pill ${abierto ? '' : 'cerrado'}">${abierto ? 'Abierto' : 'Cerrado'}</span><span class="stagechip">${esc(c.fases[f] || '')}</span></div>
    <div class="sub">${esc(c.descripcion)}</div>
    <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<a role="tab" href="#/caso/${id}/${k}" aria-selected="${k === tab}">${t}</a>`).join('')}</div>
    ${vistas[tab] || vistas.panel}</div>`;

  if (esProfesor() && abierto) api('/estudiantes').then((es) => { const s = $('#est'); if (s) s.innerHTML = '<option value="">Elige…</option>' + es.map((e) => `<option value="${e.id}" ${e.id === c.estudiante?.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join(''); }).catch(() => {});
  const reload = (msg) => { toast(msg); detalle(id, tab); };
  main.onclick = async (ev) => {
    const b = ev.target.closest('[data-a]'); if (!b || b.type === 'file') return;
    const a = b.dataset.a;
    if (a === 'avanzar') act(b, $('#eAv'), async () => { const r = await api(`/casos/${id}/avanzar`, { method: 'POST' }); reload('Expediente en fase: ' + sinNum(r.fase)); });
    if (a === 'aprobar' || a === 'observar') act(b, $('#eRev'), async () => { await api(`/casos/${id}/revision`, { method: 'POST', body: { decision: a, comentario: $('#rev').value } }); reload(a === 'aprobar' ? 'Borrador aprobado' : 'Correcciones enviadas al estudiante'); });
    if (a === 'cerrar') act(b, $('#eCer'), async () => { if (!$('#res').value) throw new Error('Elige el resultado antes de cerrar'); await api(`/casos/${id}/cerrar`, { method: 'POST', body: { resultado: $('#res').value } }); reload('Expediente cerrado'); });
    if (a === 'tarea') act(b, $('#eT'), async () => { await api(`/casos/${id}/actividades`, { method: 'POST', body: { nombre: $('#tn').value, fecha: $('#tf').value } }); reload('Actividad agregada'); });
    if (a === 'completar') act(b, null, async () => { await api(`/actividades/${b.dataset.id}/completar`, { method: 'POST' }); reload('Actividad completada'); });
    if (a === 'asignar') act(b, $('#eAs'), async () => { await api(`/casos/${id}/asignar`, { method: 'POST', body: { estudianteId: $('#est').value } }); reload('Estudiante asignado'); });
    if (a === 'audiencia') act(b, $('#eAu'), async () => { await api(`/casos/${id}/audiencias`, { method: 'POST', body: { titulo: c.area === 'Conciliación' ? 'Audiencia de conciliación' : 'Cita con el solicitante', inicio: $('#ai').value, lugar: $('#al').value } }); reload('Audiencia programada en el calendario de la clínica'); });
  };
  main.onchange = (ev) => {
    const inp = ev.target; if (inp.type !== 'file' || !inp.files[0]) return;
    const fd = new FormData(); fd.append('archivo', inp.files[0]);
    if (inp.dataset.a === 'version') fd.append('documentoId', inp.dataset.id);
    const box = $('#eD'); box.innerHTML = '<span class="meta">Subiendo…</span>';
    api(`/casos/${id}/documentos`, { method: 'POST', form: fd }).then((d) => reload(inp.dataset.a === 'version' ? `Versión ${d.latest_document_version?.version_number} guardada` : 'Documento subido')).catch((e) => showErr(box, e));
  };
}

// ---------- Registro de solicitante (3 pasos, 1–2 campos por paso) ----------
async function nuevo() {
  const d = { nombre: '', apellido: '', cedula: 'V-', sede: ME.opciones.sede[0], area: '', materia: '', descripcion: '' };
  let paso = 0;
  const pasos = [
    () => `<h2>1. ¿Quién solicita la ayuda?</h2><div class="row"><div><label for="nombre">Nombre</label><input id="nombre" value="${esc(d.nombre)}" autocomplete="off"></div><div><label for="apellido">Apellido</label><input id="apellido" value="${esc(d.apellido)}" autocomplete="off"></div></div>`,
    () => `<h2>2. Identificación y sede</h2><label for="cedula">Cédula de identidad</label><input id="cedula" value="${esc(d.cedula)}" placeholder="V-12345678" inputmode="text">
      <label for="sede">Sede donde se atiende</label><select id="sede">${ME.opciones.sede.map((s) => `<option ${s === d.sede ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`,
    () => `<h2>3. ¿Qué necesita?</h2><div class="opts" role="radiogroup" aria-label="Área">
      <label class="opt"><input type="radio" name="area" value="asesoria" ${d.area === 'asesoria' ? 'checked' : ''}><b>Asesoría</b><small>Orientación o un documento legal.</small></label>
      <label class="opt"><input type="radio" name="area" value="conciliacion" ${d.area === 'conciliacion' ? 'checked' : ''}><b>Conciliación</b><small>Acuerdo entre dos partes en audiencia.</small></label></div>
      <label for="materia">Materia</label><select id="materia"><option value="">Elige…</option>${ME.opciones.materia.map((m) => `<option ${m === d.materia ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
      <label for="descripcion">Describe el caso en pocas palabras</label><textarea id="descripcion" maxlength="500">${esc(d.descripcion)}</textarea>`,
  ];
  const guardar = () => { for (const k of ['nombre', 'apellido', 'cedula', 'sede', 'materia', 'descripcion']) { const el = $('#' + k); if (el) d[k] = el.value; } const r = $('input[name=area]:checked'); if (r) d.area = r.value; };
  const validar = () => {
    if (paso === 0 && (!d.nombre.trim() || !d.apellido.trim())) return 'Escribe el nombre y el apellido';
    if (paso === 1 && !/^[VE]-?\d{6,9}$/i.test(d.cedula)) return 'La cédula debe tener el formato V-12345678';
    if (paso === 2 && !d.area) return 'Elige asesoría o conciliación';
    if (paso === 2 && !d.materia) return 'Elige la materia';
    if (paso === 2 && d.descripcion.trim().length < 15) return 'Describe el caso en al menos una frase';
    return '';
  };
  const pintar = () => {
    main.innerHTML = `<div class="wizard"><h1>Registrar solicitante</h1><div class="sub">Se crea el contacto y el expediente en Clio.</div>
      <div class="steps" aria-label="Paso ${paso + 1} de 3">${[0, 1, 2].map((i) => `<span class="${i <= paso ? 'on' : ''}"></span>`).join('')}</div>
      <div class="card">${pasos[paso]()}<div class="err" id="eW"></div>
      <div class="foot">${paso ? `<button class="btn sec" id="atras">Atrás</button>` : '<a class="btn sec" href="#/">Cancelar</a>'}<button class="btn" id="sig">${paso < 2 ? 'Continuar' : 'Crear expediente'}</button></div></div></div>`;
    $('input,select', main)?.focus();
    $('#atras')?.addEventListener('click', () => { guardar(); paso--; pintar(); });
    $('#sig').addEventListener('click', (ev) => {
      guardar(); const e = validar(); if (e) return showErr($('#eW'), e);
      if (paso < 2) { paso++; return pintar(); }
      act(ev.currentTarget, $('#eW'), async () => { const r = await api('/casos', { method: 'POST', body: d }); toast(`Expediente ${r.numero} creado`); location.hash = '#/caso/' + r.id; });
    });
    main.onkeydown = (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') $('#sig').click(); };
  };
  main.onclick = null; main.onchange = null;
  pintar();
}

// ---------- Abu dentro del portal + puente al expediente ----------
async function abu(casoId) {
  const casos = (await api('/casos')).filter((c) => c.estado === 'Open');
  main.className = 'full';
  const ruta = { consulta: '/consultation/legal-query', documentos: '/consultation/document-analysis' };
  main.innerHTML = `<div class="abu"><iframe id="abuf" title="Asistente legal Abu" src="${ME.abu + ruta.consulta}" allow="microphone; clipboard-write"></iframe>
    <aside><h1 style="font-size:24px">Asistente Abu</h1><p class="meta">Consulta la normativa venezolana o analiza un documento. Luego copia la respuesta y guárdala en el expediente.</p>
      <div class="seg" role="group" aria-label="Herramienta de Abu"><button data-r="consulta" aria-pressed="true">Consulta legal</button><button data-r="documentos" aria-pressed="false">Analizar documento</button></div>
      <label for="caso">Expediente</label><select id="caso"><option value="">Elige el caso…</option>${casos.map((c) => `<option value="${c.id}" ${String(c.id) === casoId ? 'selected' : ''}>${esc(c.numero)} · ${esc(c.solicitante)}</option>`).join('')}</select>
      <button class="btn sec" id="ctx" style="margin-top:10px;justify-content:center">${icon('content_copy')}Copiar contexto del caso para Abu</button>
      <div class="meta" style="margin-top:6px">Entrada: datos del expediente en Clio → pégalos en Abu. Salida: la respuesta de Abu → se guarda como nota en Clio.</div>
      <label for="tit">Título</label><input id="tit" value="Análisis con Abu" maxlength="120">
      <label for="txt">Análisis de Abu</label><textarea id="txt" placeholder="Pega aquí la respuesta de Abu"></textarea>
      <button class="btn" id="guardar" style="margin-top:14px;justify-content:center">Guardar análisis en el expediente</button><div class="err" id="eA"></div>
      <p class="meta" style="margin-top:12px">Abu permite hasta 50 consultas al día.</p></aside></div>`;
  main.onclick = (ev) => { const b = ev.target.closest('[data-r]'); if (!b) return; $('#abuf').src = ME.abu + ruta[b.dataset.r]; main.querySelectorAll('[data-r]').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
  main.onchange = null;
  $('#ctx').addEventListener('click', (ev) => act(ev.currentTarget, $('#eA'), async () => {
    const id = $('#caso').value; if (!id) throw new Error('Elige primero el expediente');
    const c = await api('/casos/' + id);
    const pend = c.actividades.filter((t) => t.status !== 'complete').map((t) => `- ${t.name} (plazo ${t.due_at})`).join('\n') || '- Ninguna';
    const texto = `Actúa como asesor de una clínica jurídica en Venezuela. Analiza este caso con base en la legislación venezolana vigente y cita los artículos aplicables.\n\nExpediente: ${c.numero}\nÁrea: ${c.area}\nMateria: ${c.materia || 'no indicada'}\nHechos: ${c.descripcion}\nFase actual: ${sinNum(c.fases[c.faseActual])}\nActividades pendientes:\n${pend}\n\nIndica: 1) normas aplicables, 2) derechos y obligaciones de las partes, 3) recomendación para el solicitante.`;
    await navigator.clipboard.writeText(texto);
    toast('Contexto copiado: pégalo en Abu');
  }));
  $('#guardar').addEventListener('click', (ev) => act(ev.currentTarget, $('#eA'), async () => {
    const id = $('#caso').value; if (!id) throw new Error('Elige el expediente donde guardar el análisis');
    await api(`/casos/${id}/notas`, { method: 'POST', body: { titulo: $('#tit').value, texto: $('#txt').value } });
    $('#txt').value = ''; toast('Análisis guardado en el expediente');
  }));
}

// ---------- Indicadores (RF-12) ----------
async function indicadores() {
  const k = await api('/indicadores');
  main.onclick = null; main.onchange = null;
  const barras = (lista, unidad, campo = 'promedio') => {
    const max = Math.max(1, ...lista.map((x) => x[campo]));
    return lista.length ? lista.map((x) => `<div class="b"><span>${esc(x.nombre)}</span><i style="width:${(x[campo] / max) * 100}%"></i><em>${x[campo]} ${x[campo] === 1 && unidad === 'casos' ? 'caso' : unidad}</em></div>`).join('') : '<p class="meta">Aún no hay casos cerrados.</p>';
  };
  main.innerHTML = `<div class="page"><div class="head"><div><h1>Indicadores de la clínica</h1><div class="sub">Tiempo promedio de atención: días desde la apertura hasta el cierre del caso.</div></div></div>
    <div class="kpis"><div class="card kpi"><b>${k.abiertos}</b><span>Casos abiertos</span></div><div class="card kpi"><b>${k.enRevision}</b><span>Esperando revisión</span></div>
      <div class="card kpi"><b>${k.cerrados}</b><span>Casos cerrados</span></div><div class="card kpi"><b>${k.promedioGeneral ?? '—'}</b><span>Días promedio de atención</span></div></div>
    <div class="cols" style="grid-template-columns:1fr 1fr;margin-top:14px"><div class="card bars"><h2>Por área</h2>${barras(k.porArea, 'días')}</div><div class="card bars"><h2>Por profesor</h2>${barras(k.porProfesor, 'días')}</div></div>
    <div class="card bars" style="margin-top:14px"><h2>Resultados de los expedientes cerrados</h2>${barras(k.porResultado, 'casos', 'casos')}</div></div>`;
}

render();
