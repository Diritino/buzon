export class AppError extends Error {
  /**
   * Error operacional controlado para respuestas HTTP seguras.
   * @param {string} message Mensaje comprensible para el cliente (sin secretos ni rutas internas).
   * @param {number} statusCode Código HTTP.
   * @param {string} code Código interno legible.
   * @param {Array|object|null} details Detalles de validación seguros.
   */
  constructor(message, statusCode = 500, code = "INTERNAL_ERROR", details = null) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
  }
}
