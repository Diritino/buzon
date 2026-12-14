import crypto from "node:crypto";
import { v4 as uuidv4 } from "uuid";

/**
 * Gestiona claves de idempotencia (para reintentos de red) y detección suave
 * de posibles envíos repetidos sin bloquear quejas legítimas del mismo ciudadano.
 */
export class IdempotencyService {
  /**
   * @param {{ ttlMinutes?: number, softDuplicateWindowMinutes?: number }} options
   */
  constructor({ ttlMinutes = 60, softDuplicateWindowMinutes = 10 } = {}) {
    this.ttlMs = Math.max(1, ttlMinutes) * 60 * 1000;
    this.softWindowMs = Math.max(1, softDuplicateWindowMinutes) * 60 * 1000;
    this.records = new Map();
    this.recentFingerprints = new Map();
  }

  /**
   * Genera un identificador temporal UUID para trazabilidad interna de la petición.
   * @returns {string}
   */
  generateRequestId() {
    return uuidv4();
  }

  /**
   * Limpia entradas vencidas en memoria.
   * @param {number} now
   */
  pruneExpired(now = Date.now()) {
    for (const [key, entry] of this.records.entries()) {
      if (entry.status === "completed" && entry.expiresAt <= now) {
        this.records.delete(key);
      }
    }
    for (const [hash, entry] of this.recentFingerprints.entries()) {
      if (entry.expiresAt <= now) {
        this.recentFingerprints.delete(hash);
      }
    }
  }

  /**
   * Calcula una huella SHA-256 no reversible (sin almacenar PII en claro) para
   * detectar posibles envíos idénticos recientes sin rechazar solicitudes legítimas.
   * @param {{ cedula: string, area: string, motivo: string, descripcion: string }} payload
   * @returns {string}
   */
  buildContentFingerprint(payload) {
    const normalized = [
      String(payload.cedula || "").trim(),
      String(payload.area || "").trim().toUpperCase(),
      String(payload.motivo || "").trim().toUpperCase(),
      String(payload.descripcion || "").trim().replace(/\s+/g, " ").toLowerCase()
    ].join("|");
    return crypto.createHash("sha256").update(normalized).digest("hex");
  }

  /**
   * Verifica si existe una coincidencia reciente (detección informativa, no bloqueante).
   * @param {object} payload
   * @returns {{ possibleDuplicate: boolean, previousId: string|null }}
   */
  checkSoftDuplicate(payload) {
    const now = Date.now();
    this.pruneExpired(now);
    const fingerprint = this.buildContentFingerprint(payload);
    const existing = this.recentFingerprints.get(fingerprint);
    if (existing && existing.expiresAt > now) {
      return { possibleDuplicate: true, previousId: existing.id };
    }
    return { possibleDuplicate: false, previousId: null };
  }

  /**
   * Registra la huella tras confirmar la escritura exitosa en el Excel.
   * @param {object} payload
   * @param {string} solicitudId
   */
  recordSoftFingerprint(payload, solicitudId) {
    const now = Date.now();
    const fingerprint = this.buildContentFingerprint(payload);
    this.recentFingerprints.set(fingerprint, {
      id: solicitudId,
      expiresAt: now + this.softWindowMs
    });
  }

  /**
   * Ejecuta una operación garantizando idempotencia por clave UUID.
   * Si la misma clave llega concurrentemente o tras completarse, devuelve el mismo resultado.
   * Si la ejecución falla, libera la clave para permitir un reintento válido.
   * @param {string|null} idempotencyKey
   * @param {Function} executorFn
   * @returns {Promise<{ replay: boolean, result: any }>}
   */
  async runWithIdempotency(idempotencyKey, executorFn) {
    const now = Date.now();
    this.pruneExpired(now);

    if (!idempotencyKey) {
      const result = await executorFn();
      return { replay: false, result };
    }

    const existing = this.records.get(idempotencyKey);
    if (existing) {
      if (existing.status === "completed" && existing.expiresAt > now) {
        return { replay: true, result: existing.response };
      }
      if (existing.status === "in_progress") {
        const result = await existing.promise;
        return { replay: true, result };
      }
    }

    const executionPromise = (async () => {
      try {
        const result = await executorFn();
        this.records.set(idempotencyKey, {
          status: "completed",
          response: result,
          expiresAt: Date.now() + this.ttlMs
        });
        return result;
      } catch (error) {
        this.records.delete(idempotencyKey);
        throw error;
      }
    })();

    this.records.set(idempotencyKey, {
      status: "in_progress",
      promise: executionPromise,
      expiresAt: now + this.ttlMs
    });

    const result = await executionPromise;
    return { replay: false, result };
  }
}
