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
  [/^#\/caso\/(\d+)$/, detalle],
  [/^#\/nuevo$/, nuevo],
  [/^#\/abu(?:\/(\d+))?$/, abu],
  [/^#\/indicadores$/, indicadores],
];
async function render() {
  if (!ME) {
    try { ME = await (await fetch('/api/me')).json(); if (!ME.id) ME = null; } catch { ME = null; }
  }
  if (!ME) return login();
  $('#top').hidden = false;
  const h = location.hash || '#/';
  const links = [['#/', 'home', 'Inicio'], ['#/nuevo', 'person_add', 'Nuevo caso'], ['#/abu', 'auto_awesome', 'Asistente Abu']];
  if (esProfesor()) links.push(['#/indicadores', 'monitoring', 'Indicadores']);
  $('#nav').innerHTML = links.map(([u, i, t]) => `<a href="${u}" ${(u === '#/' ? h === '#/' || h === '#' : h.startsWith(u)) ? 'aria-current="page"' : ''}>${icon(i)}<span class="l">${t}</span></a>`).join('');
  $('#who').innerHTML = `<div style="text-align:right">${esc(ME.nombre)}<small>${rolNombre[ME.rol]}</small></div><a href="/auth/logout" title="Cerrar sesión" aria-label="Cerrar sesión">${icon('logout')}</a>`;
  main.className = '';
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) { main.innerHTML = '<p class="empty">Cargando…</p>'; try { await fn(...m.slice(1)); } catch (e) { main.innerHTML = `<div class="card err">${icon('error')}${esc(e.message)}</div>`; } main.focus({ preventScroll: true }); return; }
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', render);

function login() {
  $('#top').hidden = true; main.className = 'wide';
  const err = new URLSearchParams(location.search).get('error');
  main.innerHTML = `<div class="login"><div class="card">
    <div class="logo"><img src="/logo.svg" alt="" width="52" height="52"><span>Legal<b>Link</b></span></div>
    <p>Tu clínica jurídica, conectada.</p>
    ${err ? `<p class="err">${icon('error')}No se pudo iniciar sesión con Clio. Intenta de nuevo.</p>` : ''}
    <a class="btn lg" href="/auth/login" style="margin-top:14px">${icon('login')}Iniciar sesión con Clio</a>
    <p style="font-size:13px;margin-top:22px">Usa la misma cuenta de Clio Manage de la clínica.</p>
    <p style="font-size:13px" id="dev"></p></div></div>`;
  fetch('/estado').then((r) => r.json()).then((e) => {
    if (e.mock) $('#dev').innerHTML = 'Modo de desarrollo · entrar como: ' + ['estudiante', 'profesor', 'coordinador'].map((r) => `<a href="/auth/login?como=${r}">${r}</a>`).join(' · ');
  }).catch(() => {});
}

// ---------- Inicio ----------
function tarjeta(c) {
  const total = c.fases.length, n = c.faseActual + 1;
  return `<a class="card caso" href="#/caso/${c.id}">
    <div style="display:flex;justify-content:space-between"><span class="num">${esc(c.numero)}</span><span class="meta">${c.estado === 'Closed' ? icon('check') + ' Cerrado' : 'Abierto el ' + fecha(c.apertura)}</span></div>
    <div style="font-weight:600;margin-top:4px">${esc(c.solicitante)}</div>
    <p>${esc(c.descripcion)}</p>
    <span class="chip">${esc(c.area)}</span>${c.materia ? `<span class="chip">${esc(c.materia)}</span>` : ''}
    <div class="bar" aria-hidden="true"><i style="width:${(n / total) * 100}%"></i></div>
    <div class="meta">Fase ${n} de ${total} · ${esc(c.fases[c.faseActual] || '').replace(/^\d\.\s*/, '')}</div></a>`;
}
async function inicio() {
  const casos = await api('/casos');
  const abiertos = casos.filter((c) => c.estado === 'Open'), cerrados = casos.filter((c) => c.estado !== 'Open');
  const banner = ME.mock ? '<div class="banner">Modo de desarrollo: datos de ejemplo, sin conexión a Clio.</div>' : '';
  if (!esProfesor()) {
    main.innerHTML = `${banner}<div class="head"><div><h1>Mis casos</h1><div class="sub">Hola, ${esc(ME.nombre.split(' ')[0])}. Estos son los casos que tienes asignados.</div></div>
      <a class="btn" href="#/nuevo">${icon('person_add')}Registrar solicitante</a></div>
      ${abiertos.length ? `<div class="grid">${abiertos.map(tarjeta).join('')}</div>` : '<div class="card empty">No tienes casos abiertos.</div>'}
      ${cerrados.length ? `<div class="section"><h3>Cerrados</h3><div class="grid">${cerrados.map(tarjeta).join('')}</div></div>` : ''}`;
    return;
  }
  const revision = abiertos.filter((c) => c.faseActual === 4), cierre = abiertos.filter((c) => c.faseActual === c.fases.length - 1), otros = abiertos.filter((c) => !revision.includes(c) && !cierre.includes(c));
  main.innerHTML = `${banner}<div class="head"><div><h1>Bandeja del profesor</h1><div class="sub">${revision.length ? `Tienes <b>${revision.length}</b> borrador${revision.length > 1 ? 'es' : ''} esperando tu revisión.` : 'No hay borradores esperando revisión.'}</div></div></div>
    <div class="section" style="margin-top:0"><h3>${icon('rate_review')} Por revisar</h3>${revision.length ? `<div class="grid">${revision.map(tarjeta).join('')}</div>` : '<div class="card empty">Todo al día.</div>'}</div>
    ${cierre.length ? `<div class="section"><h3>${icon('task_alt')} Aprobados, listos para cerrar</h3><div class="grid">${cierre.map(tarjeta).join('')}</div></div>` : ''}
    <div class="section"><h3>En curso</h3>${otros.length ? `<div class="grid">${otros.map(tarjeta).join('')}</div>` : '<div class="card empty">Sin casos en curso.</div>'}</div>
    ${cerrados.length ? `<div class="section"><h3>Cerrados</h3><div class="grid">${cerrados.map(tarjeta).join('')}</div></div>` : ''}`;
}

// ---------- Detalle del caso ----------
async function detalle(id) {
  const c = await api('/casos/' + id);
  const abierto = c.estado === 'Open', f = c.faseActual, ultima = c.fases.length - 1;
  const tracker = `<ol class="tracker" aria-label="Progreso del caso">${c.fases.map((n, i) => `<li class="${i < f || (!abierto) ? 'done' : i === f ? 'now' : ''}" ${i === f ? 'aria-current="step"' : ''}>${esc(n.replace(/^\d\.\s*/, ''))}</li>`).join('')}</ol>`;

  let acciones = '';
  if (abierto) {
    acciones += `<a class="btn sec" href="#/abu/${c.id}">${icon('auto_awesome')}Investigar con Abu</a>`;
    if (f < 4) acciones += `<button class="btn" data-a="avanzar">${icon('arrow_forward')}${f === 3 ? 'Enviar a revisión del profesor' : 'Pasar a: ' + esc(c.fases[f + 1].replace(/^\d\.\s*/, ''))}</button>`;
    if (f === 4 && !esProfesor()) acciones += `<span class="meta">${icon('hourglass_top')} Esperando la revisión del profesor</span>`;
  }
  let panelProf = '';
  if (esProfesor() && abierto) {
    if (f === 4) panelProf += `<div class="panel" style="margin-bottom:16px"><h2>Revisar borrador</h2><p class="meta">Revisa la última versión en Documentos y decide.</p>
      <label for="rev">Comentario para el estudiante</label><textarea id="rev" placeholder="Obligatorio si pides correcciones"></textarea>
      <div class="actions" style="margin-top:12px"><button class="btn" data-a="aprobar">${icon('check')}Aprobar</button><button class="btn sec" data-a="observar">${icon('edit_note')}Pedir correcciones</button></div><div class="err" id="eRev"></div></div>`;
    if (f === ultima) panelProf += `<div class="panel" style="margin-bottom:16px"><h2>Cerrar caso</h2>
      <label for="res">Resultado del caso</label><select id="res"><option value="">Elige el resultado…</option>${ME.resultadosPorArea[c.areaId].map((r) => `<option>${esc(r)}</option>`).join('')}</select>
      <div class="actions" style="margin-top:12px"><button class="btn" data-a="cerrar">${icon('lock')}Cerrar caso</button></div><div class="err" id="eCer"></div></div>`;
  }

  const venc = (t) => t.status !== 'complete' && t.due_at && t.due_at < hoy();
  main.innerHTML = `<div class="head"><div><div class="meta"><a href="#/">${icon('arrow_back')} Volver</a></div>
      <h1>${esc(c.numero)} · ${esc(c.solicitante)}</h1><div class="sub">${esc(c.descripcion)}</div></div></div>
    <div class="card">${tracker}${acciones ? `<div class="actions" style="margin-top:22px;justify-content:center">${acciones}</div>` : ''}<div class="err" id="eAv" style="justify-content:center"></div></div>
    <div class="detail"><div>
      <div class="card"><h3>Actividades y plazos</h3><ul class="list">${c.actividades.length ? c.actividades.map((t) => `<li>
          <input type="checkbox" class="check" data-a="completar" data-id="${t.id}" ${t.status === 'complete' ? 'checked disabled' : ''} aria-label="Marcar como hecha: ${esc(t.name)}">
          <div class="t">${esc(t.name)}<small class="${venc(t) ? 'venc' : ''}">${venc(t) ? icon('warning') + ' Vencida · ' : ''}${t.status === 'complete' ? 'Hecha' : 'Plazo: ' + fecha(t.due_at)} · ${esc(t.assignee?.name || '')}</small></div></li>`).join('') : '<li class="meta">Sin actividades.</li>'}</ul>
        ${abierto ? `<details class="form"><summary>${icon('add')}Nueva actividad</summary><div class="row"><div><label for="tn">Actividad</label><input id="tn" maxlength="120"></div><div style="flex:0 0 170px"><label for="tf">Plazo</label><input id="tf" type="date" min="${hoy()}"></div><button class="btn" data-a="tarea">Agregar</button></div><div class="err" id="eT"></div></details>` : ''}</div>
      <div class="card" style="margin-top:16px"><h3>Documentos</h3><ul class="list">${c.documentos.length ? c.documentos.map((d) => `<li>${icon('description')}<div class="t">${esc(d.name)}<small>Versión ${d.latest_document_version?.version_number || 1} · ${fecha(d.updated_at)}</small></div>
          <a class="btn text" href="/api/documentos/${d.id}/descargar" target="_blank" rel="noopener" aria-label="Descargar ${esc(d.name)}">${icon('download')}</a>
          ${abierto ? `<label class="btn text" style="margin:0" title="Subir nueva versión">${icon('upload')}<span class="l">Nueva versión</span><input type="file" hidden data-a="version" data-id="${d.id}"></label>` : ''}</li>`).join('') : '<li class="meta">Sin documentos.</li>'}</ul>
        ${abierto ? `<label class="btn sec" style="margin-top:8px;width:auto">${icon('upload_file')}Subir documento<input type="file" hidden data-a="subir"></label>` : ''}<div class="err" id="eD"></div></div>
      <div class="card" style="margin-top:16px"><h3>Notas y análisis</h3><ul class="list">${c.notas.length ? c.notas.map((n) => `<li><div class="t"><b>${esc(n.subject)}</b><small>${esc(n.author?.name || '')} · ${fechaHora(n.created_at)}</small><div class="nota">${esc(n.detail)}</div></div></li>`).join('') : '<li class="meta">Sin notas. Usa “Investigar con Abu” y guarda el análisis aquí.</li>'}</ul></div>
    </div><aside>
      ${panelProf}
      <div class="card"><h3>Datos del caso</h3><dl style="margin-top:10px">
        <dt>Área</dt><dd>${esc(c.area)}</dd><dt>Materia</dt><dd>${esc(c.materia || '—')}</dd><dt>Sede</dt><dd>${esc(c.sede || '—')}</dd>
        <dt>Profesor</dt><dd>${esc(c.profesor?.name || '—')}</dd><dt>Estudiante</dt><dd>${esc(c.estudiante?.name || 'Sin asignar')}</dd>
        <dt>Apertura</dt><dd>${fecha(c.apertura)}</dd>${c.cierre ? `<dt>Cierre</dt><dd>${fecha(c.cierre)}</dd>` : ''}${c.resultado ? `<dt>Resultado</dt><dd>${esc(c.resultado)}</dd>` : ''}</dl>
        ${esProfesor() && abierto ? `<details class="form"><summary>${icon('swap_horiz')}Asignar estudiante</summary><div class="row"><select id="est" aria-label="Estudiante"><option value="">Cargando…</option></select><button class="btn" data-a="asignar">Asignar</button></div><div class="err" id="eAs"></div></details>` : ''}</div>
      <div class="card" style="margin-top:16px"><h3>Audiencias y citas</h3><ul class="list">${c.audiencias.length ? c.audiencias.map((e) => `<li>${icon('event')}<div class="t">${esc(e.summary)}<small>${fechaHora(e.start_at)}${e.location ? ' · ' + esc(e.location) : ''}</small></div></li>`).join('') : '<li class="meta">Sin audiencias programadas.</li>'}</ul>
        ${esProfesor() && abierto ? `<details class="form"><summary>${icon('add')}Programar audiencia</summary><label for="ai">Fecha y hora</label><input id="ai" type="datetime-local"><label for="al">Lugar</label><select id="al"><option>Sala de conciliación · Sede Caracas</option><option>Sala de conciliación · Sede Guayana</option><option>Videollamada</option></select><button class="btn" style="margin-top:12px" data-a="audiencia">Programar</button><div class="err" id="eAu"></div></details>` : ''}</div>
    </aside></div>`;

  if (esProfesor() && abierto) api('/estudiantes').then((es) => { const s = $('#est'); if (s) s.innerHTML = '<option value="">Elige…</option>' + es.map((e) => `<option value="${e.id}" ${e.id === c.estudiante?.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join(''); }).catch(() => {});
  const reload = (msg) => { toast(msg); detalle(id); };
  main.onclick = async (ev) => {
    const b = ev.target.closest('[data-a]'); if (!b || b.type === 'file') return;
    const a = b.dataset.a;
    if (a === 'avanzar') act(b, $('#eAv'), async () => { const r = await api(`/casos/${id}/avanzar`, { method: 'POST' }); reload('Caso en fase: ' + r.fase.replace(/^\d\.\s*/, '')); });
    if (a === 'aprobar' || a === 'observar') act(b, $('#eRev'), async () => { await api(`/casos/${id}/revision`, { method: 'POST', body: { decision: a, comentario: $('#rev').value } }); reload(a === 'aprobar' ? 'Borrador aprobado' : 'Correcciones enviadas al estudiante'); });
    if (a === 'cerrar') act(b, $('#eCer'), async () => { if (!$('#res').value) throw new Error('Elige el resultado antes de cerrar'); await api(`/casos/${id}/cerrar`, { method: 'POST', body: { resultado: $('#res').value } }); reload('Caso cerrado'); });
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
    () => `<h2>¿Quién solicita la ayuda?</h2><div class="row"><div><label for="nombre">Nombre</label><input id="nombre" value="${esc(d.nombre)}" autocomplete="off"></div><div><label for="apellido">Apellido</label><input id="apellido" value="${esc(d.apellido)}" autocomplete="off"></div></div>`,
    () => `<h2>Identificación y sede</h2><label for="cedula">Cédula de identidad</label><input id="cedula" value="${esc(d.cedula)}" placeholder="V-12345678" inputmode="text">
      <label for="sede">Sede donde se atiende</label><select id="sede">${ME.opciones.sede.map((s) => `<option ${s === d.sede ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`,
    () => `<h2>¿Qué necesita?</h2><div class="opts" role="radiogroup" aria-label="Área">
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
    main.innerHTML = `<div class="wizard"><div class="meta"><a href="#/">${icon('arrow_back')} Cancelar</a></div><h1 style="margin-top:8px">Registrar solicitante</h1>
      <div class="steps" aria-label="Paso ${paso + 1} de 3">${[0, 1, 2].map((i) => `<span class="${i <= paso ? 'on' : ''}"></span>`).join('')}</div>
      <div class="card">${pasos[paso]()}<div class="err" id="eW"></div>
      <div class="foot">${paso ? `<button class="btn sec" id="atras">${icon('arrow_back')}Atrás</button>` : '<span></span>'}<button class="btn" id="sig">${paso < 2 ? 'Continuar' + icon('arrow_forward') : icon('save') + 'Crear expediente'}</button></div></div></div>`;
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
  main.className = 'wide';
  const ruta = { consulta: '/consultation/legal-query', documentos: '/consultation/document-analysis' };
  main.innerHTML = `<div class="abu"><iframe id="abuf" title="Asistente legal Abu" src="${ME.abu + ruta.consulta}" allow="microphone; clipboard-write"></iframe>
    <aside><h2>${icon('auto_awesome')} Asistente Abu</h2><p class="meta">Consulta la normativa venezolana o analiza un documento. Luego copia la respuesta y guárdala en el expediente.</p>
      <div class="tabs"><button class="btn sec" data-r="consulta">Consulta legal</button><button class="btn sec" data-r="documentos">Analizar documento</button></div>
      <label for="caso">Expediente</label><select id="caso"><option value="">Elige el caso…</option>${casos.map((c) => `<option value="${c.id}" ${String(c.id) === casoId ? 'selected' : ''}>${esc(c.numero)} · ${esc(c.solicitante)}</option>`).join('')}</select>
      <label for="tit">Título</label><input id="tit" value="Análisis con Abu" maxlength="120">
      <label for="txt">Análisis de Abu</label><textarea id="txt" placeholder="Pega aquí la respuesta de Abu"></textarea>
      <button class="btn lg" id="guardar" style="margin-top:14px;justify-content:center">${icon('save')}Guardar análisis en el expediente</button><div class="err" id="eA"></div>
      <p class="meta" style="margin-top:12px">Abu permite hasta 50 consultas al día.</p></aside></div>`;
  main.onclick = (ev) => { const b = ev.target.closest('[data-r]'); if (b) $('#abuf').src = ME.abu + ruta[b.dataset.r]; };
  main.onchange = null;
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
  main.innerHTML = `<div class="head"><div><h1>Indicadores de la clínica</h1><div class="sub">Tiempo promedio de atención: días desde la apertura hasta el cierre del caso.</div></div></div>
    <div class="kpis"><div class="card kpi"><b>${k.abiertos}</b><span>Casos abiertos</span></div><div class="card kpi"><b>${k.enRevision}</b><span>Esperando revisión</span></div>
      <div class="card kpi"><b>${k.cerrados}</b><span>Casos cerrados</span></div><div class="card kpi"><b>${k.promedioGeneral ?? '—'}</b><span>Días promedio de atención</span></div></div>
    <div class="detail" style="grid-template-columns:1fr 1fr"><div class="card bars"><h3>Por área</h3>${barras(k.porArea, 'días')}</div><div class="card bars"><h3>Por profesor</h3>${barras(k.porProfesor, 'días')}</div></div>
    <div class="card bars" style="margin-top:20px"><h3>Resultados de los casos cerrados</h3>${barras(k.porResultado, 'casos', 'casos')}</div>`;
}

render();
