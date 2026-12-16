# LegalLink · Tepuy Software

Portal unificado para clínicas jurídicas universitarias. Integra **Clio Manage** (gestión de expedientes, API REST v4) y **Abu** (asistente legal con IA, embebido) en una sola interfaz para estudiantes y profesores, en los procesos de **asesoría** y **conciliación**.

## Arquitectura (cliente/servidor, 3 capas, MVC)

| Capa | Dónde | Qué hace |
|---|---|---|
| Presentación (Vista) | `public/` | HTML, CSS y JS sin frameworks. Identidad LegalLink (6 colores, Inter, Material Symbols). |
| Lógica (Controlador) | `server.js` | Rutas `/api/*`, roles, validación de precondiciones y flujo de valor. |
| Datos (Modelo) | `src/clio.js` → Clio Manage | No hay base de datos propia: los datos viven en Clio. |

- **Clio**: inicio de sesión con OAuth 2.0; el servidor actúa de intermediario porque Clio no permite llamadas desde el navegador (CORS).
- **Abu**: se muestra en un `iframe` (`/consultation/legal-query` y `/consultation/document-analysis`) con micrófono habilitado. El botón **"Guardar análisis en el expediente"** crea una Nota en Clio: es el puente entre los dos módulos.

## Requisitos funcionales cubiertos

| RF | Función en el portal |
|---|---|
| RF-01…04 | Asistente Abu (consultas, análisis de casos, borradores, análisis de documentos) |
| RF-05 | Registrar solicitante y expediente (asistente de 3 pasos) |
| RF-06 | El profesor asigna el estudiante |
| RF-07 | Detalle del caso: datos, notas y análisis |
| RF-08 | Actividades y audiencias (calendario de la clínica) |
| RF-09 | Documentos con versionado y revisión (aprobar / pedir correcciones) |
| RF-10 | Plazos de actividades; vencidas en rojo |
| RF-11 | Cierre con resultado obligatorio, validado por área |
| RF-12 | Indicadores: tiempo promedio de atención por área y por profesor |

## Diagrama de contexto (SRS, figura 4)

| Entidad externa | Entradas al sistema | Salidas del sistema |
|---|---|---|
| Solicitante de asesoría | Solicitud, datos de identificación, certificación de ingresos, documentos probatorios | Citación a entrevista inicial, análisis jurídico (nota), documento legal redactado, constancia de remisión |
| Solicitante de conciliación | Solicitud, datos de identificación, certificación de ingresos, recaudos | Citación a audiencia, acta de conciliación, constancias de no acuerdo, no comparecencia y asunto no conciliable |
| Parte convocada | Datos de identificación, confirmación de asistencia, documentos de soporte | Citación a audiencia, acta de conciliación, constancia de no acuerdo |
| Instituciones de remisión | Acuse de recibo de la remisión | Oficio de remisión, copia del expediente |
| Universidad (Escuela de Derecho) | Nómina de estudiantes y profesores (usuarios y grupos de Clio) | Constancia de horas de práctica, informe estadístico de gestión (CSV) |

Fuera del alcance de esta versión: calificaciones y calendario académico (no hay RF que los pida). Las actas y constancias salen de plantillas de Clio (`/plantillas`); las citaciones, el oficio, la copia del expediente y la constancia de práctica se generan en `src/documentos.js` con los datos del expediente.

**Roles**: se leen de los grupos de Clio. Grupo *Profesores* → profesor; administrador de Clio → coordinación (misma vista del profesor); el resto → estudiante.

## Ejecutar en local

```bash
npm install
npm run dev        # modo de desarrollo con datos de ejemplo (sin Clio)
# abre http://localhost:3000 y entra como estudiante o profesor
```

Con Clio real (en la laptop, sin publicar en internet):

1. En Clio: Ajustes → Aplicaciones de desarrollador → nueva aplicación con *Redirect URI* `http://127.0.0.1:3000/auth/callback`.
2. Copia `.env.example` como `.env` y pega el *Client ID* y el *Client Secret*.
3. Ejecuta `npm start` y abre `http://127.0.0.1:3000`.

## Publicar en Render

1. En Clio: Ajustes → Aplicaciones de desarrollador → nueva aplicación, con *Redirect URI* `https://<tu-servicio>.onrender.com/auth/callback`.
2. En Render: **New → Blueprint** y elige este repositorio (usa `render.yaml`).
3. Completa `CLIO_CLIENT_ID`, `CLIO_CLIENT_SECRET` y `CLIO_REDIRECT_URI`.

> En el plan gratuito, Render apaga el servicio tras 15 min sin uso; la primera visita tarda ~50 s. Ábrelo antes de la demo.
