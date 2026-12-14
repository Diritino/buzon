export const FORM_LIMITS = Object.freeze({
  EDAD_MIN: 16,
  EDAD_MAX: 120,
  MIN_DESCRIPTION_LENGTH: 15,
  MAX_DESCRIPTION_LENGTH: 2000,
  MAX_NAME_LENGTH: 80,
  MAX_EMAIL_LENGTH: 100,
  MAX_CITY_LENGTH: 80,
  SEXO_PERMITIDOS: Object.freeze(["Femenino", "Masculino", "Prefiero no especificar"]),
  ALLOWED_EXTENSIONS: Object.freeze([".jpg", ".jpeg", ".png", ".pdf"]),
  ALLOWED_MIME_TYPES: Object.freeze(["image/jpeg", "image/png", "application/pdf"]),
  DANGEROUS_EXTENSIONS: Object.freeze([
    ".exe", ".bat", ".cmd", ".sh", ".vbs", ".js", ".mjs", ".cjs",
    ".scr", ".msi", ".com", ".pif", ".application", ".gadget",
    ".php", ".py", ".ps1", ".dll", ".jar", ".hta", ".reg"
  ]),
  ESTADO_INICIAL: "recibida"
});

/**
 * Catálogo oficial de áreas municipales y motivos (sincronizado con index.html).
 */
export const AREAS_MOTIVOS = Object.freeze({
  "1-AGUA POTABLE Y ALCANTARILLADO": Object.freeze([
    "Instalación de servicio de Agua Potable",
    "Conexión al Servicio de Alcantarillado",
    "Certificado de Factibilidad de Servicios",
    "Servicio de reconexión de agua",
    "Cambio de medidor",
    "Servicio de derivación de servicio de agua",
    "Otro"
  ]),
  "2-AVALUOS Y CATASTROS": Object.freeze([
    "Certificado de catastros de predios urbanos y rurales",
    "Informe técnicos de predios urbanos y rurales",
    "Atención en ventanillas",
    "Inspeccion de campo",
    "Otro"
  ]),
  "3-CAMAL": Object.freeze([
    "Prestacion de instalaciones del camal municipal",
    "Otro"
  ]),
  "4-COMISARIA": Object.freeze([
    "PERMISO PARA INHUMACION EN EL CEMENTERIO MUNICIPAL EN EL CANTÓN DE SAN MIGUEL DE LOS BANCOS",
    "SOLICITUD PARA EL ARRENDAMIENTO DE LOS LOCALES DEL MERCADO MUNICIPAL EN EL CANTÓN DE SAN MIGUEL DE LOS BANCOS",
    "PERMISOS PARA LA OCUPACIÓN DEL ESPACIO PÚBLICO EN EL CANTÓN DE SAN MIGUEL DE LOS BANCOS",
    "SOLICITUD PARA EL ARRENDAMIENTO DE LOS LOCALES EN EL PATIO DE COMIDAS EN LA PARROQUIA DE MINDO",
    "PERMISO PARA EL FUNCIONAMIENTO DE TERCENAS Y COMERCIALIZACIÓN DE PRODUCTOS CARNICOS Y SUS DERIVADOS",
    "SOLICITUD PARA EL ARRENDAMIENTO DE LOS ESPACIOS EN LA CASCADA DEL AMOR",
    "PERMISOS PARA LA UTILACION DEL COLISEO MUNICIPAL EN EL CANTÓN DE SAN MIGUEL DE LOS BANCOS",
    "Otro"
  ]),
  "5-CULTURA Y DEPORTE": Object.freeze([
    "ACTIVIDADES DESARROLLADAS DESDE LA UNIDAD DE CULTURA Y DEPORTE EN EL MES DE FEBRERO DEL 2026",
    "Aseo y barrido de calles",
    "Recolección de residuos orgánicos e inorgánicos",
    "Atención a denuncias por afectación ambiental",
    "Otro"
  ]),
  "6-GESTION AMBIENTAL": Object.freeze([
    "Mantenimiento de áreas verdes y espacios públicos",
    "Certificados de No afectación Presuntiva para actividades productivas y económicas, acorde a su nivel de impacto",
    "Talleres de Educación Ambiental",
    "Otro"
  ]),
  "7-GESTION DE RIESGOS": Object.freeze([
    "Informes Tecnico de no estar en zona de Riesgos",
    "Otro"
  ]),
  "8-JUNTA DE PROTECCION DE DERECHOS": Object.freeze([
    "Aprobación de Plan de Contingencia para Espectáculos o Eventos de Concentración Masiva",
    "1.- DENUNCIAS Y MEDIDAS ADMINISTRATIVAS DE PROTECCION NNA",
    "2.- AUDIENCIAS DE CONTESTACION Y SEGUIMIENTO NIÑAS, NIÑOS Y ADOLESCENTES",
    "2.- DENUNCIAS Y MEDIDAS ADMINISTRATIVAS DE PROTECCION MUJERES VICTIMAS DE VIOLENCIA",
    "3.- DENUNCIAS MEDIDAS ADMINISTRATIVAS DE PROTECCION ADULTOS/AS MAYORES",
    "Otro"
  ]),
  "9-OBRAS PUBLICAS": Object.freeze([
    "LEVANTAMIENTOS PLANIMÉTRICOS Y TOPOGRAFICOS",
    "Otro"
  ]),
  "10-PLANIFICACION": Object.freeze([
    "1. LÍNEA DE FÁBRICA URBANA Y RURAL",
    "2. FACTIBILIDAD DE OCUPACIÓN DE USO DE SUELO",
    "3. PERMISO PARA TRABAJOS VARIOS",
    "4. APROBACIÓN DE PLANOS ARQUITECTÓNICOS",
    "5. PERMISO DE CONSTRUCCIÓN",
    "6. PERMISO DE HABITABILIDAD",
    "Otro"
  ]),
  "11-PROYECTOS SOCIALES": Object.freeze([
    "Proyecto de Adulto Mayor Atención Diurna SMB y Mindo (Ejecución Directa)",
    "Proyecto de Discapacidad, modalidad Atención en el Hogar y la Comunidad, Servicio Extramural, ejecución MDH y ejecución directa GADMSMB",
    "Proyecto de Adulto Mayor Atención Domiciliaria Ejecución Directa, Servicio Extramural",
    "Proyecto de Adulto Mayor Atención Domiciliaria, Convenio MDH, Servicio Extramural",
    "Proyecto de Protección Especial para la Erradicación del trabajo Infantil, modalidad Erradicación del Trabajo Infantil, Convenio MDH, Servicio Extramural",
    "Proyecto de Protección Especial Apoyo y Custodia Familiar, Convenio MDH, Servicio Extramural",
    "Proyecto de Adulto Mayor, Espacios de Socialización y Encuentro con Alimentación, Convenio MDH, Servicio Extramural",
    "Otro"
  ]),
  "12-REGISTRO DE LA PROPIEDAD": Object.freeze([
    "Certificado de Gravamen, Bienes Raíces, Búsqueda, Estatuto Personal y Ventas",
    "Certificación Mercantil",
    "Razones de Inscripción",
    "Inscripción de Propiedades",
    "Inscripciones Mercantiles",
    "Otro"
  ]),
  "13-RENTAS": Object.freeze([
    "PATENTES MUNICIPALES",
    "ALCABALAS",
    "INSCRIPCIONES REGISTRO DE LA PROPIEDAD",
    "EMISION DE TITULOS AGENCIA NACIONAL DE TRANSITO",
    "PLUSVALIA",
    "Otro"
  ]),
  "14-SECRETARIA GENERAL": Object.freeze([
    "Providencias de adjudicacion",
    "Levantamiento de prohibiciones de enajenar lotes de terreno",
    "Copias Certificadas de la documentacion solicitada",
    "Otro"
  ]),
  "15-TESORERIA": Object.freeze([
    "IMPUESTO PREDIAL URBANO",
    "IMPUESTO PREDIAL RURAL",
    "ALCABALA",
    "PATENTE MUNICIPAL",
    "CERTIFICADO DE GRAVAMENES",
    "CAMBIO DE NOMBRE",
    "CANCELACION DE HIPOTECAS",
    "RAZON DE INSCRIPCION",
    "HIPOTECAS ABIERTAS",
    "PLUSVALIA",
    "INSCRIPCION REGISTRO DE LA PROPIEDAD",
    "INSCRIPCION DE EMBARGOS, DEMANDAS, SENTENCIAS PROHIBICION DE ENAJENAR, Y SUS CANCELACIONES",
    "REGISTRO CONSTITUCION DE COMPAÑIAS 2026",
    "POSESIONES EFECTIVAS",
    "DERECHO DE TIERRA",
    "ACTIVOS TOTALES",
    "SOLICITUD GENERAL",
    "NO AFECTACION PRESUNTIVA",
    "ELABORACION DE MINUTA",
    "FORMULARIO DE LINEA DE FABRICA",
    "CERTIFICADO DE AVALUO DE PREDIOS URBANOS Y RURALES",
    "CERTIFICADO LIBERATORIO DE PLUSVALIA 2026 DONACION A LEGITIMARIOS",
    "CERTIFICADO DE LINEA DE FABRICA 2025",
    "CERTIFICADO DE BUSQUEDA 2025",
    "CONTRIBUCION ESPECIAL DE MEJORA CEM 2025",
    "VENTA DE BIENES MEM GADMSMB-LM-CNSP-2026",
    "PERMISO DE TRABAJO VARIOS PARA CONSTRUCCION 2026",
    "COLOCACIÓN DE LINEAS DE FABRICA, LINDEROS, REPLANTEO",
    "COLOCACIÓN DE LINEAS DE FABRICA, LINDEROS, REPLANTEO EJES VIALES",
    "CERTIFICADO DE BIENES RAICES DE HASTA 5 BIENES 2026",
    "CERTIFICADO DE PROPIEDAD NO AFECTADA POR EL PLAN REGULADOR 2026",
    "APROBACIÓN DE PLANOS 2026 MEM 003-CPOT-GADMSB-2026",
    "APROBACIÓN DE PLANOS 2026",
    "RECTIFICACIONES DE DATOS, MEDIDAS Y CABIDA 2025",
    "CERTIFICADO DE VENTAS 2025",
    "APROBACION DE LOTIZACIONES, URBANIZACIONES Y QUINTAS VACACIONALES CON FINES DE LUCRO 2026",
    "CERTIFICADO POR EL NUMERO DE VENTAS 2026 (5)",
    "REGISTRO MERCANTIL - INSCRIPCIÓN DE NOMBRAMIENTOS 2026 GERENTE",
    "LUAF GADMSMB",
    "MATRICULACION VEHICULAR",
    "CONSUMO DEL SERVICIO DE AGUA POTABLE",
    "DERECHO DE CONEXION DE SERVICIO DE AGUA POTABLE",
    "CAMBIO DE MEDIDOR",
    "RECONEXIÓN DEL SERVICIO DE AGUA",
    "INHUMACIÓN Y EXHUMACIÓN 2025",
    "VIA PUBLICA – PUESTOS OCASIONALES 2026",
    "DESPOSTE DE GANADO MENOR 2026",
    "DESPOSTE DE GANADO MAYOR 2026",
    "Otro"
  ]),
  "16-TRANSITO": Object.freeze([
    "Emisión de matrícula por primera vez",
    "Renovación de Matricula Anual De Vehículos",
    "Revisión Anual Vehículo Publico – Comercial",
    "Traspaso de Dominio",
    "Cambio De Servicio de Particular a Público",
    "Certificado Único Vehicular",
    "Duplicado De Matricula Por Perdida",
    "Bloqueo y desbloqueo en el sistema",
    "Entrega de PLACAS por perdida",
    "Emisión de Permiso de Operación",
    "Cambio de servicio o Deshabilitación Vehicular o de Socio",
    "Otro"
  ]),
  "17-TURISMO": Object.freeze([
    "Asesoramiento en procesos de legalización para establecimientos turísticos. Asesorar en la recopilación de los requisitos para los permisos LUAF",
    "Se ha generado siete permisos de Licencias de Funcionamiento",
    "Otro"
  ]),
  "18-DIRECCION DE DESARROLLO SOCIAL Y CULTURAL": Object.freeze([
    "ATENCIÓN AL INFOCENTRO GANADEROS ORENSES MES DE FEBRERO DEL 2026",
    "Otro"
  ])
});
