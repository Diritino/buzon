import { AREAS_MOTIVOS, FORM_LIMITS } from "../config/catalog.js";

export function createConfigController({ config }) {
  return (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        municipio: config.municipioNombre,
        ciudadPorDefecto: config.ciudadPorDefecto,
        idPrefix: config.idPrefix,
        edadMin: FORM_LIMITS.EDAD_MIN,
        edadMax: FORM_LIMITS.EDAD_MAX,
        minDescriptionLength: FORM_LIMITS.MIN_DESCRIPTION_LENGTH,
        maxDescriptionLength: FORM_LIMITS.MAX_DESCRIPTION_LENGTH,
        sexoPermitidos: FORM_LIMITS.SEXO_PERMITIDOS,
        maxFileSizeMb: config.maxFileSizeMb,
        maxFilesPerSubmission: config.maxFilesPerSubmission,
        allowedExtensions: FORM_LIMITS.ALLOWED_EXTENSIONS,
        allowedMimeTypes: FORM_LIMITS.ALLOWED_MIME_TYPES,
        areasMotivos: AREAS_MOTIVOS
      }
    });
  };
}
