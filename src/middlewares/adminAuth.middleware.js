import crypto from "node:crypto";
import { AppError } from "../utils/AppError.js";

/**
 * Middleware preparado para proteger futuros endpoints administrativos mediante Bearer token
 * con comparación en tiempo constante. No se expone ningún endpoint administrativo público en v1.
 */
export function createAdminAuthMiddleware(config) {
  return (req, _res, next) => {
    const expectedToken = config.adminApiToken;
    if (!expectedToken || expectedToken.length < 24) {
      return next(
        new AppError(
          "Los endpoints administrativos no están habilitados en esta configuración.",
          503,
          "ADMIN_AUTH_NOT_CONFIGURED"
        )
      );
    }

    const authHeader = req.get("Authorization") || "";
    const prefix = "Bearer ";
    if (!authHeader.startsWith(prefix)) {
      return next(new AppError("Autenticación administrativa requerida.", 401, "UNAUTHORIZED"));
    }

    const providedBuf = Buffer.from(authHeader.slice(prefix.length).trim(), "utf8");
    const expectedBuf = Buffer.from(expectedToken, "utf8");

    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return next(new AppError("Credenciales administrativas inválidas.", 403, "FORBIDDEN"));
    }

    return next();
  };
}
