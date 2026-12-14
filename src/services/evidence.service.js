import { FORM_LIMITS } from "../config/catalog.js";
import { AppError } from "../utils/AppError.js";
import { logger } from "../utils/logger.js";

const EXTENSION_TO_CANONICAL_TYPE = Object.freeze({
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf"
});

/**
 * Inspecciona los magic bytes reales del buffer para evitar archivos renombrados maliciosos.
 * @param {Buffer} buffer
 * @returns {"image/jpeg" | "image/png" | "application/pdf" | null}
 */
export function detectFileSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // PDF: %PDF-
  const headerAscii = buffer.subarray(0, 5).toString("ascii");
  if (headerAscii === "%PDF-") {
    return "application/pdf";
  }

  return null;
}

/**
 * Obtiene la extensión normalizada y verifica que no contenga extensiones peligrosas.
 * @param {string} originalName
 * @returns {string}
 */
export function extractSafeExtension(originalName) {
  if (!originalName || typeof originalName !== "string") {
    throw new AppError("El nombre del archivo adjunto no es válido.", 400, "INVALID_FILE_NAME");
  }

  const lower = originalName.trim().toLowerCase();
  const segments = lower.split(".");
  if (segments.length < 2) {
    throw new AppError("El archivo debe tener una extensión permitida (.jpg, .jpeg, .png, .pdf).", 400, "MISSING_FILE_EXTENSION");
  }

  // Bloquea extensiones ejecutables en cualquier segmento (ej. payload.exe.jpg o script.php)
  for (let i = 1; i < segments.length; i += 1) {
    const ext = `.${segments[i]}`;
    if (FORM_LIMITS.DANGEROUS_EXTENSIONS.includes(ext)) {
      throw new AppError(
        "El tipo de archivo seleccionado no está permitido por razones de seguridad.",
        400,
        "DANGEROUS_FILE_TYPE"
      );
    }
  }

  const finalExt = `.${segments[segments.length - 1]}`;
  if (!FORM_LIMITS.ALLOWED_EXTENSIONS.includes(finalExt)) {
    throw new AppError(
      "Formato no permitido. Solo se aceptan archivos JPG, JPEG, PNG o PDF.",
      400,
      "UNSUPPORTED_FILE_EXTENSION"
    );
  }
  return finalExt;
}

/**
 * Servicio para validar, nombrar, subir y revertir evidencias adjuntas.
 */
export class EvidenceService {
  /**
   * @param {{ maxFileSizeMb?: number, maxFilesPerSubmission?: number }} options
   */
  constructor({ maxFileSizeMb = 5, maxFilesPerSubmission = 5 } = {}) {
    this.maxFileSizeBytes = maxFileSizeMb * 1024 * 1024;
    this.maxFilesPerSubmission = maxFilesPerSubmission;
  }

  /**
   * Valida completamente todos los archivos adjuntos (extensión, MIME, tamaño y firma binaria real).
   * @param {Array<{ originalname: string, mimetype: string, size: number, buffer: Buffer }>} files
   * @returns {Array<{ originalname: string, extension: string, mimeType: string, size: number, buffer: Buffer }>}
   */
  validateFiles(files = []) {
    if (!Array.isArray(files) || files.length === 0) {
      return [];
    }

    if (files.length > this.maxFilesPerSubmission) {
      throw new AppError(
        `Solo se permiten hasta ${this.maxFilesPerSubmission} archivos de evidencia por solicitud.`,
        400,
        "TOO_MANY_FILES"
      );
    }

    return files.map((file) => {
      if (!file || !Buffer.isBuffer(file.buffer)) {
        throw new AppError("No se pudo leer el contenido del archivo adjunto.", 400, "UNREADABLE_FILE");
      }

      if (file.size <= 0 || file.buffer.length <= 0) {
        throw new AppError("El archivo adjunto está vacío.", 400, "EMPTY_FILE");
      }

      if (file.size > this.maxFileSizeBytes || file.buffer.length > this.maxFileSizeBytes) {
        const maxMb = Math.round((this.maxFileSizeBytes / (1024 * 1024)) * 10) / 10;
        throw new AppError(
          `El archivo supera el tamaño máximo permitido de ${maxMb} MB.`,
          400,
          "FILE_TOO_LARGE"
        );
      }

      const extension = extractSafeExtension(file.originalname);
      const declaredMime = String(file.mimetype || "").toLowerCase();
      if (!FORM_LIMITS.ALLOWED_MIME_TYPES.includes(declaredMime)) {
        throw new AppError(
          "Tipo MIME no permitido. Solo se aceptan imágenes JPG/PNG o documentos PDF.",
          400,
          "UNSUPPORTED_MIME_TYPE"
        );
      }

      const detectedSignature = detectFileSignature(file.buffer);
      const expectedByExtension = EXTENSION_TO_CANONICAL_TYPE[extension];
      if (!detectedSignature || detectedSignature !== expectedByExtension || detectedSignature !== declaredMime) {
        throw new AppError(
          "El contenido real del archivo no coincide con un formato JPG, PNG o PDF válido.",
          400,
          "FILE_CONTENT_MISMATCH"
        );
      }

      return {
        originalname: file.originalname,
        extension,
        mimeType: detectedSignature,
        size: file.buffer.length,
        buffer: file.buffer
      };
    });
  }

  /**
   * Genera el nombre institucional vinculado al identificador de la solicitud.
   * - 1 archivo: QUE-2026-00001.jpg
   * - Múltiples archivos: QUE-2026-00001_1.jpg, QUE-2026-00001_2.pdf
   * @param {string} solicitudId
   * @param {number} index
   * @param {number} total
   * @param {string} extension
   * @returns {string}
   */
  buildEvidenceFileName(solicitudId, index, total, extension) {
    if (total === 1) {
      return `${solicitudId}${extension}`;
    }
    return `${solicitudId}_${index + 1}${extension}`;
  }

  /**
   * Sube las evidencias al adaptador de almacenamiento. Si falla a mitad de camino,
   * revierte las subidas ya realizadas para evitar archivos huérfanos.
   * @param {object} storageAdapter
   * @param {string} evidencesFolderId
   * @param {string} solicitudId
   * @param {Array} validatedFiles
   * @returns {Promise<{ uploaded: Array<{ fileId: string, fileName: string, webViewLink: string }>, cellValue: string }>}
   */
  async uploadAll(storageAdapter, evidencesFolderId, solicitudId, validatedFiles = []) {
    if (!validatedFiles || validatedFiles.length === 0) {
      return { uploaded: [], cellValue: "Sin evidencia" };
    }

    const uploaded = [];
    try {
      for (let i = 0; i < validatedFiles.length; i += 1) {
        const file = validatedFiles[i];
        const fileName = this.buildEvidenceFileName(solicitudId, i, validatedFiles.length, file.extension);
        const stored = await storageAdapter.uploadEvidence(
          evidencesFolderId,
          fileName,
          file.mimeType,
          file.buffer
        );
        uploaded.push({
          fileId: stored.fileId,
          fileName,
          webViewLink: stored.webViewLink
        });
      }

      const cellValue = uploaded.map((item) => item.webViewLink).join(" | ");
      return { uploaded, cellValue };
    } catch (error) {
      await this.rollbackUploaded(storageAdapter, uploaded);
      throw error;
    }
  }

  /**
   * Elimina archivos subidos cuando falla el registro posterior en Excel.
   * @param {object} storageAdapter
   * @param {Array<{ fileId: string, fileName: string }>} uploadedFiles
   */
  async rollbackUploaded(storageAdapter, uploadedFiles = []) {
    if (!uploadedFiles || uploadedFiles.length === 0) return;

    for (const item of uploadedFiles) {
      try {
        await storageAdapter.deleteFile(item.fileId);
        logger.info("Evidencia revertida para evitar archivo huérfano", {
          fileName: item.fileName
        });
      } catch (rollbackError) {
        logger.error("No se pudo revertir archivo de evidencia huérfano; requiere limpieza manual", {
          fileName: item.fileName,
          fileId: item.fileId,
          error: rollbackError
        });
      }
    }
  }
}
