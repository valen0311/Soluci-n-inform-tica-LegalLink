// Cliente de la API REST v4 de Clio Manage.
// El navegador no puede llamar a Clio directamente (CORS), por eso todas las
// llamadas pasan por este servidor, que agrega el token OAuth del usuario.
const { CLIO_BASE } = require('./config');

// Reintenta si la red corta la conexión (ECONNRESET, timeouts): común con internet inestable
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchR(url, opts, intentos = 4) {
  for (let i = 1; ; i++) {
    try { return await fetch(url, { ...opts, signal: AbortSignal.timeout(20000) }); }
    catch (e) {
      if (i >= intentos) throw new ClioError(503, 'No hay conexión con Clio. Revisa el internet e intenta de nuevo.');
      console.warn(`Conexión con Clio interrumpida (intento ${i}), reintentando…`);
      await espera(600 * i);
    }
  }
}

class ClioError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function authorizeUrl(state) {
  const p = new URLSearchParams({
    response_type: 'code',
    client_id: process.env.CLIO_CLIENT_ID,
    redirect_uri: process.env.CLIO_REDIRECT_URI,
    state,
  });
  return `${CLIO_BASE}/oauth/authorize?${p}`;
}

async function tokenRequest(params) {
  const r = await fetchR(`${CLIO_BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.CLIO_CLIENT_ID,
      client_secret: process.env.CLIO_CLIENT_SECRET,
      ...params,
    }),
  });
  if (!r.ok) throw new ClioError(r.status, 'No se pudo obtener el token de Clio');
  const t = await r.json();
  return { access: t.access_token, refresh: t.refresh_token || params.refresh_token, expires: Date.now() + (t.expires_in || 2592000) * 1000 };
}

const exchangeCode = (code) => tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: process.env.CLIO_REDIRECT_URI });
const refreshToken = (refresh) => tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh });

// Llamada genérica. `sess.tokens` se renueva automáticamente si vence.
// Clio limita cada usuario a ~50 consultas por minuto. Para no llegar al límite:
//  · las lecturas (GET) repetidas en pocos segundos se responden desde una caché corta de la sesión,
//    que se vacía en cuanto esa sesión escribe algo (POST/PATCH/PUT/DELETE);
//  · si Clio responde 429, se espera lo que indique (Retry-After) y se reintenta.
const CACHE_MS = 10000;
const SIN_CACHE = /^document_automations/; // se consulta en bucle hasta que el PDF esté listo
async function call(sess, method, path, { query, body } = {}) {
  if (sess.tokens.expires - Date.now() < 60000 && sess.tokens.refresh) {
    sess.tokens = await refreshToken(sess.tokens.refresh);
  }
  const qs = query ? '?' + new URLSearchParams(query) : '';
  const key = path + qs;
  sess.cache ||= new Map();
  if (method === 'GET' && !SIN_CACHE.test(path)) {
    const hit = sess.cache.get(key);
    if (hit && Date.now() - hit.t < CACHE_MS) return structuredClone(hit.data);
  } else if (method !== 'GET') sess.cache.clear();
  for (let intento = 1; ; intento++) {
    const r = await fetchR(`${CLIO_BASE}/api/v4/${path}.json${qs}`, {
      method,
      headers: { Authorization: `Bearer ${sess.tokens.access}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify({ data: body }) : undefined,
    });
    if (r.status === 429 && intento <= 3) {
      const seg = Math.min(65, Number(r.headers.get('retry-after')) || 20);
      console.warn(`Clio pidió esperar ${seg}s (límite de consultas); reintentando ${path}`);
      await espera(seg * 1000 + 300);
      continue;
    }
    if (r.status === 204) return null;
    const json = await r.json().catch(() => ({}));
    if (r.status === 429) throw new ClioError(429, 'Clio está limitando las consultas por un momento. Espera unos segundos y vuelve a intentar.');
    if (!r.ok) throw new ClioError(r.status, json?.error?.message || `Error ${r.status} en Clio`);
    if (method === 'GET' && !SIN_CACHE.test(path)) sess.cache.set(key, { t: Date.now(), data: structuredClone(json.data) });
    return json.data;
  }
}

// Subida de documentos en 3 pasos (crear registro → PUT al almacenamiento → confirmar).
// Si se indica `documentId`, Clio crea una NUEVA VERSIÓN de ese documento (RF-09).
async function uploadDocument(sess, { matterId, documentId, name, buffer, contentType }) {
  const parent = documentId ? { id: documentId, type: 'Document' } : { id: matterId, type: 'Matter' };
  const doc = await call(sess, 'POST', 'documents', {
    query: { fields: 'id,latest_document_version{uuid,put_url,put_headers}' },
    body: { name, parent },
  });
  const v = doc.latest_document_version;
  const headers = {};
  for (const h of v.put_headers) headers[h.name] = h.value;
  if (contentType && !headers['Content-Type']) headers['Content-Type'] = contentType;
  const put = await fetchR(v.put_url, { method: 'PUT', headers, body: buffer });
  if (!put.ok) throw new ClioError(put.status, 'No se pudo subir el archivo a Clio');
  return call(sess, 'PATCH', `documents/${doc.id}`, {
    query: { fields: 'id,name,latest_document_version{version_number}' },
    body: { uuid: v.uuid, fully_uploaded: true },
  });
}

async function downloadUrl(sess, documentId) {
  const r = await fetchR(`${CLIO_BASE}/api/v4/documents/${documentId}/download`, {
    headers: { Authorization: `Bearer ${sess.tokens.access}` },
    redirect: 'manual',
  });
  return r.headers.get('location');
}

module.exports = { authorizeUrl, exchangeCode, call, uploadDocument, downloadUrl, ClioError };
