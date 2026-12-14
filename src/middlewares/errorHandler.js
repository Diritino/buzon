import multer from "multer";
import { AppError } from "../utils/AppError.js";
import { logger } from "../utils/logger.js";

export function notFoundHandler(_req, res) {
  res.status(404).json({
    success: false,
    message: "Recurso no encontrado.",
    code: "NOT_FOUND"
  });
}

export function createErrorHandler(config) {
  return (err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      let message = "Error al procesar los archivos adjuntos.";
      if (err.code === "LIMIT_FILE_SIZE") {
        message = `El archivo supera el tamaño máximo permitido de ${config.maxFileSizeMb} MB.`;
      } else if (err.code === "LIMIT_FILE_COUNT") {
        message = `Solo se permiten hasta ${config.maxFilesPerSubmission} archivos de evidencia por solicitud.`;
      }
      return res.status(400).json({
        success: false,
        message,
        code: err.code || "UPLOAD_ERROR"
      });
    }

    if (err instanceof AppError) {
      const body = {
        success: false,
        message: err.message,
        code: err.code
      };
      if (err.details) {
        body.details = err.details;
      }
      return res.status(err.statusCode).json(body);
    }

    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({
        success: false,
        message: "El cuerpo JSON de la solicitud tiene un formato inválido.",
        code: "INVALID_JSON"
      });
    }

    logger.error("Error no controlado en la aplicación", { error: err });

    return res.status(500).json({
      success: false,
      message: "Ocurrió un error interno al procesar su solicitud. Por favor, inténtelo nuevamente.",
      code: "INTERNAL_SERVER_ERROR"
    });
  };
}
