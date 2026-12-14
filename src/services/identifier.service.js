import { AppError } from "../utils/AppError.js";

/**
 * Servicio de generación y verificación de identificadores consecutivos anuales.
 * Formato: QUE-YYYY-00001
 */
export class IdentifierService {
  /**
   * @param {{ prefix?: string }} options
   */
  constructor({ prefix = "QUE" } = {}) {
    this.prefix = String(prefix || "QUE").toUpperCase();
  }

  /**
   * Extrae el número correlativo si el identificador pertenece al año indicado.
   * @param {string} idValue
   * @param {number} year
   * @returns {number|null}
   */
  parseSequenceForYear(idValue, year) {
    if (!idValue || typeof idValue !== "string") return null;
    const escapedPrefix = this.prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escapedPrefix}-(${year})-(\\d+)$`, "i");
    const match = idValue.trim().match(pattern);
    if (!match) return null;
    const sequence = Number.parseInt(match[2], 10);
    return Number.isSafeInteger(sequence) && sequence > 0 ? sequence : null;
  }

  /**
   * Formatea un identificador consecutivo con relleno de 5 dígitos.
   * @param {number} year
   * @param {number} sequence
   * @returns {string}
   */
  formatId(year, sequence) {
    return `${this.prefix}-${year}-${String(sequence).padStart(5, "0")}`;
  }

  /**
   * Calcula el siguiente identificador disponible revisando todos los IDs existentes del Excel.
   * No depende del número de filas y se reinicia automáticamente al cambiar de año.
   * @param {string[]} existingIds
   * @param {number} year
   * @returns {string}
   */
  computeNextId(existingIds = [], year = new Date().getFullYear()) {
    let maxSequence = 0;
    const normalizedExisting = new Set();

    for (const rawId of existingIds) {
      if (typeof rawId !== "string") continue;
      const trimmed = rawId.trim();
      if (!trimmed) continue;
      normalizedExisting.add(trimmed.toUpperCase());

      const seq = this.parseSequenceForYear(trimmed, year);
      if (seq !== null && seq > maxSequence) {
        maxSequence = seq;
      }
    }

    let candidateSeq = maxSequence + 1;
    let candidateId = this.formatId(year, candidateSeq);
    while (normalizedExisting.has(candidateId.toUpperCase())) {
      candidateSeq += 1;
      candidateId = this.formatId(year, candidateSeq);
    }
    return candidateId;
  }

  /**
   * Garantiza que el identificador nuevo no exista previamente en el Excel.
   * @param {string[]} existingIds
   * @param {string} candidateId
   */
  assertIdDoesNotExist(existingIds = [], candidateId) {
    const target = String(candidateId || "").trim().toUpperCase();
    const exists = existingIds.some(
      (id) => typeof id === "string" && id.trim().toUpperCase() === target
    );
    if (exists) {
      throw new AppError(
        "Se detectó un conflicto al asignar el identificador de la solicitud. Intente nuevamente.",
        409,
        "DUPLICATE_IDENTIFIER_CONFLICT"
      );
    }
  }
}
