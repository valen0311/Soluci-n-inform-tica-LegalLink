// Identificadores de la cuenta de Clio "Clínica Jurídica LegalLink".
// Se crearon en el paso 3 (configuración de Clio).
module.exports = {
  CLIO_BASE: 'https://app.clio.com',
  ABU_URL: 'https://abu.dpana.com.ve',
  AREAS: { asesoria: 74741903, conciliacion: 74741918 },
  GRUPO_COMISION: 24018338,
  GRUPOS: { profesores: 'Profesores', estudiantes: 'Estudiantes' },
  CALENDARIO_CLINICA: 9596063,
  CAMPOS: {
    cedula: 21874013,
    ingresos: 21874028,
    resultado: 21874043,
    materia: 21874058,
    sede: 21874073,
  },
  OPCIONES: {
    ingresos: { 'Menos de 1 salario mínimo': 12023543, 'Entre 1 y 3 salarios mínimos': 12023558, 'Más de 3 salarios mínimos': 12023573 },
    materia: { Civil: 12023693, Familia: 12023708, Laboral: 12023723, Arrendamiento: 12023738, Mercantil: 12023753, Otra: 12023768 },
    sede: { 'Sede Caracas': 12023783, 'Sede Guayana': 12023798, 'Atención remota': 12023813 },
    resultado: {
      'Asesoría entregada': 12023588, 'Documento legal entregado': 12023603, 'Remitido': 12023618,
      'Conciliación exitosa (acta)': 12023633, 'No acuerdo': 12023648, 'No comparecencia': 12023663, 'Asunto no conciliable': 12023678,
    },
  },
  CATEGORIA_ACTAS: 64320128,
  // Plantillas de Clio (salidas de los procesos de la Visión, figuras 5 y 6)
  PLANTILLAS: {
    acta: 'Acta de Conciliación.docx',
    noAcuerdo: 'Constancia de No Acuerdo.docx',
    remision: 'Constancia de Remisión.docx',
    noComparecencia: 'Constancia de No Comparecencia.docx',
    noConciliable: 'Constancia de Asunto No Conciliable.docx',
  },
  // Resultados válidos según el área (validación inmediata de precondiciones)
  RESULTADOS_POR_AREA: {
    74741903: ['Asesoría entregada', 'Documento legal entregado', 'Remitido'],
    74741918: ['Conciliación exitosa (acta)', 'No acuerdo', 'No comparecencia', 'Asunto no conciliable', 'Remitido'],
  },
};
