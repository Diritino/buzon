import rateLimit from "express-rate-limit";

export function createGeneralRateLimiter(config) {
  return rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Demasiadas solicitudes desde esta dirección. Intenta nuevamente en unos minutos.",
      code: "RATE_LIMIT_EXCEEDED"
    }
  });
}

export function createSubmissionRateLimiter(config) {
  return rateLimit({
    windowMs: config.submitRateLimitWindowMs,
    max: config.submitRateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Has superado el límite temporal de envíos. Por favor espera unos minutos antes de intentar nuevamente.",
      code: "SUBMIT_RATE_LIMIT_EXCEEDED"
    }
  });
}
