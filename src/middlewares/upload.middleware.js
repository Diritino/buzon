import multer from "multer";
import { FORM_LIMITS } from "../config/catalog.js";
import { extractSafeExtension } from "../services/evidence.service.js";
import { AppError } from "../utils/AppError.js";

const ALLOWED_FILE_FIELDS = new Set(["evidencia", "evidencias", "archivoEvidencia", "archivo"]);

export function createUploadMiddleware(config) {
  const maxFileSizeBytes = config.maxFileSizeMb * 1024 * 1024;
  const maxFiles = config.maxFilesPerSubmission;

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxFileSizeBytes,
      files: maxFiles,
      fields: 30,
      fieldSize: 64 * 1024
    },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_FILE_FIELDS.has(file.fieldname)) {
        return cb(
          new AppError(
            "Campo de archivo no permitido en la solicitud.",
            400,
            "UNEXPECTED_FILE_FIELD"
          )
        );
      }

      try {
        extractSafeExtension(file.originalname);
      } catch (err) {
        return cb(err);
      }

      const mime = String(file.mimetype || "").toLowerCase();
      if (!FORM_LIMITS.ALLOWED_MIME_TYPES.includes(mime)) {
        return cb(
          new AppError(
            "Formato de archivo no permitido. Solo se aceptan JPG, JPEG, PNG o PDF.",
            400,
            "UNSUPPORTED_MIME_TYPE"
          )
        );
      }

      return cb(null, true);
    }
  });

  return (req, res, next) => {
    const handler = upload.any();
    handler(req, res, (err) => {
      if (err) {
        return next(err);
      }
      return next();
    });
  };
}
