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
    resultado: 21874043,
    materia: 21874058,
    sede: 21874073,
  },
  OPCIONES: {
    materia: { Civil: 12023693, Familia: 12023708, Laboral: 12023723, Arrendamiento: 12023738, Mercantil: 12023753, Otra: 12023768 },
    sede: { 'Sede Caracas': 12023783, 'Sede Guayana': 12023798, 'Atención remota': 12023813 },
    resultado: {
      'Asesoría entregada': 12023588, 'Documento legal entregado': 12023603, 'Remitido': 12023618,
      'Conciliación exitosa (acta)': 12023633, 'No acuerdo': 12023648, 'No comparecencia': 12023663, 'Asunto no conciliable': 12023678,
    },
  },
  // Resultados válidos según el área (validación inmediata de precondiciones)
  RESULTADOS_POR_AREA: {
    74741903: ['Asesoría entregada', 'Documento legal entregado', 'Remitido'],
    74741918: ['Conciliación exitosa (acta)', 'No acuerdo', 'No comparecencia', 'Asunto no conciliable', 'Remitido'],
  },
};
