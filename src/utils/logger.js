const SENSITIVE_KEYS = new Set([
  "cedula",
  "correo",
  "email",
  "telefono",
  "nombres",
  "apellidos",
  "descripcion",
  "authorization",
  "privatekey",
  "clientsecret",
  "refreshtoken",
  "accesstoken",
  "token",
  "password",
  "adminapitoken"
]);

function sanitizeValue(value, depth = 0) {
  if (depth > 4) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      code: value.code
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (SENSITIVE_KEYS.has(normalized)) {
        clean[key] = "[REDACTED]";
      } else {
        clean[key] = sanitizeValue(val, depth + 1);
      }
    }
    return clean;
  }
  return value;
}

function emit(level, message, meta = null) {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    message
  };
  if (meta && typeof meta === "object") {
    payload.meta = sanitizeValue(meta);
  }
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message, meta) => emit("info", message, meta),
  warn: (message, meta) => emit("warn", message, meta),
  error: (message, meta) => emit("error", message, meta)
};
