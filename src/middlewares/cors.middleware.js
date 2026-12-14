import { AppError } from "../utils/AppError.js";

/**
 * Configura CORS estricto para los orígenes autorizados en CORS_ORIGIN.
 */
export function createCorsMiddleware(config) {
  const allowedOrigins = new Set(config.corsOrigins || []);

  return (req, res, next) => {
    const origin = req.headers.origin;
    if (!origin) {
      return next();
    }

    if (!allowedOrigins.has(origin)) {
      return next(
        new AppError("Origen no autorizado por la política CORS.", 403, "CORS_ORIGIN_FORBIDDEN")
      );
    }

    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Idempotency-Key");
    res.setHeader("Access-Control-Max-Age", "600");

    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    return next();
  };
}
