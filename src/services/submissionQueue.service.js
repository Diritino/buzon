import { FORM_LIMITS } from "../config/catalog.js";
import { getEcuadorDateParts } from "../utils/dateTime.js";
import { logger } from "../utils/logger.js";
import { AppError } from "../utils/AppError.js";

/**
 * Orquestador secuencial con bloqueo exclusivo de escritura (single-instance mutex + cola FIFO).
 * Garantiza que nunca existan operaciones simultáneas de lectura-modificación-escritura
 * sobre el archivo Excel anual y evita archivos de evidencia huérfanos ante fallos.
 */
export class SubmissionQueueService {
  /**
   * @param {{
   *   storageAdapter: object,
   *   excelService: import('./excel.service.js').ExcelService,
   *   identifierService: import('./identifier.service.js').IdentifierService,
   *   evidenceService: import('./evidence.service.js').EvidenceService,
   *   idempotencyService: import('./idempotency.service.js').IdempotencyService,
   *   timezone?: string
   * }} deps
   */
  constructor({
    storageAdapter,
    excelService,
    identifierService,
    evidenceService,
    idempotencyService,
    timezone = "America/Guayaquil"
  }) {
    this.storageAdapter = storageAdapter;
    this.excelService = excelService;
    this.identifierService = identifierService;
    this.evidenceService = evidenceService;
    this.idempotencyService = idempotencyService;
    this.timezone = timezone;

    this._tail = Promise.resolve();
    this._activeLock = false;
    this._pendingCount = 0;
  }

  getQueueStatus() {
    return {
      locked: this._activeLock,
      pending: this._pendingCount
    };
  }

  /**
   * Encola una operación dentro del bloqueo exclusivo secuencial.
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  enqueueExclusive(task) {
    this._pendingCount += 1;
    const run = this._tail.then(async () => {
      this._activeLock = true;
      try {
        return await task();
      } finally {
        this._activeLock = false;
        this._pendingCount -= 1;
      }
    });

    // Mantener la cadena viva aunque una tarea falle
    this._tail = run.catch(() => {});
    return run;
  }

  /**
   * Asegura que exista la estructura del año y el archivo Excel anual.
   * @param {number} year
   */
  async _ensureAnnualExcel(year) {
    const structure = await this.storageAdapter.ensureYearStructure(year);
    let excelMeta = await this.storageAdapter.findExcelFile(structure.yearFolderId);

    if (!excelMeta) {
      const initialBuffer = await this.excelService.createInitialWorkbookBuffer();
      excelMeta = await this.storageAdapter.createExcelFile(structure.yearFolderId, initialBuffer);
    }

    return { structure, excelMeta };
  }

  /**
   * Consulta una referencia del siguiente identificador disponible sin reservarlo.
   * @param {Date} now
   * @returns {Promise<{ nextId: string, year: number, reserved: false }>}
   */
  async previewNextIdentifier(now = new Date()) {
    const { year } = getEcuadorDateParts(now, this.timezone);
    return this.enqueueExclusive(async () => {
      const structure = await this.storageAdapter.ensureYearStructure(year);
      const excelMeta = await this.storageAdapter.findExcelFile(structure.yearFolderId);
      if (!excelMeta) {
        return {
          nextId: this.identifierService.formatId(year, 1),
          year,
          reserved: false
        };
      }
      const { buffer } = await this.storageAdapter.downloadExcelFile(excelMeta.fileId);
      const { existingIds } = await this.excelService.loadWorkbookAndIds(buffer);
      return {
        nextId: this.identifierService.computeNextId(existingIds, year),
        year,
        reserved: false
      };
    });
  }

  /**
   * Registra una solicitud completa de forma idempotente, secuencial y atómica respecto a evidencias.
   * @param {{
   *   payload: object,
   *   files: Array,
   *   idempotencyKey?: string|null,
   *   now?: Date
   * }} input
   */
  async submitSolicitud({ payload, files = [], idempotencyKey = null, now = new Date() }) {
    // Validar archivos (incluyendo firmas binarias reales) antes de adquirir el bloqueo
    const validatedFiles = this.evidenceService.validateFiles(files);
    const requestId = this.idempotencyService.generateRequestId();

    const { replay, result } = await this.idempotencyService.runWithIdempotency(
      idempotencyKey,
      () =>
        this.enqueueExclusive(async () => {
          const { year, fecha, hora } = getEcuadorDateParts(now, this.timezone);
          const softDuplicate = this.idempotencyService.checkSoftDuplicate(payload);

          if (softDuplicate.possibleDuplicate) {
            logger.warn("Posible solicitud repetida en ventana temporal (permitida sin bloqueo)", {
              requestId,
              previousId: softDuplicate.previousId,
              area: payload.area
            });
          }

          let structure;
          let excelMeta;
          let currentBuffer;
          let currentVersion;
          try {
            const ensured = await this._ensureAnnualExcel(year);
            structure = ensured.structure;
            excelMeta = ensured.excelMeta;

            const downloaded = await this.storageAdapter.downloadExcelFile(excelMeta.fileId);
            currentBuffer = downloaded.buffer;
            currentVersion = downloaded.version;
          } catch (storageError) {
            logger.error("Fallo al acceder al almacenamiento del Excel anual", {
              requestId,
              year,
              error: storageError
            });
            if (storageError instanceof AppError) {
              throw storageError;
            }
            throw new AppError(
              "No fue posible acceder al repositorio documental en este momento. Intente nuevamente.",
              503,
              "STORAGE_ACCESS_ERROR"
            );
          }

          const { existingIds } = await this.excelService.loadWorkbookAndIds(currentBuffer);
          const solicitudId = this.identifierService.computeNextId(existingIds, year);
          this.identifierService.assertIdDoesNotExist(existingIds, solicitudId);

          // Subir evidencias vinculadas al ID generado
          let uploadedEvidences = [];
          let evidenciaCellValue = "Sin evidencia";

          if (validatedFiles.length > 0) {
            try {
              const uploadResult = await this.evidenceService.uploadAll(
                this.storageAdapter,
                structure.evidencesFolderId,
                solicitudId,
                validatedFiles
              );
              uploadedEvidences = uploadResult.uploaded;
              evidenciaCellValue = uploadResult.cellValue;
            } catch (uploadError) {
              logger.error("Error al subir archivos de evidencia", {
                requestId,
                solicitudId,
                error: uploadError
              });
              if (uploadError instanceof AppError) {
                throw uploadError;
              }
              throw new AppError(
                "No fue posible almacenar los archivos de evidencia adjuntos.",
                503,
                "EVIDENCE_UPLOAD_ERROR"
              );
            }
          }

          // Preparar nuevo buffer Excel preservando filas existentes y escribir en Drive
          try {
            const { updatedBuffer } = await this.excelService.appendSolicitudRow(currentBuffer, {
              id: solicitudId,
              fecha,
              hora,
              nombres: payload.nombres,
              apellidos: payload.apellidos,
              cedula: payload.cedula,
              correo: payload.correo,
              telefono: payload.telefono,
              ciudad: payload.ciudad,
              edad: payload.edad,
              sexo: payload.sexo,
              area: payload.area,
              motivo: payload.motivo,
              descripcion: payload.descripcion,
              evidencia: evidenciaCellValue,
              estado: FORM_LIMITS.ESTADO_INICIAL
            });

            await this.storageAdapter.updateExcelFile(excelMeta.fileId, updatedBuffer, currentVersion);
          } catch (writeError) {
            // Recuperación crítica: revertir evidencias recién subidas si falla la escritura del Excel
            await this.evidenceService.rollbackUploaded(this.storageAdapter, uploadedEvidences);
            logger.error("Fallo al actualizar el archivo Excel anual; evidencias revertidas", {
              requestId,
              solicitudId,
              error: writeError
            });
            if (writeError instanceof AppError) {
              throw writeError;
            }
            throw new AppError(
              "No fue posible registrar su solicitud en el archivo institucional. Intente nuevamente.",
              503,
              "EXCEL_WRITE_ERROR"
            );
          }

          this.idempotencyService.recordSoftFingerprint(payload, solicitudId);

          logger.info("Solicitud registrada correctamente en Excel", {
            requestId,
            solicitudId,
            year,
            area: payload.area,
            evidenciasCount: uploadedEvidences.length
          });

          return {
            id: solicitudId,
            estado: FORM_LIMITS.ESTADO_INICIAL,
            possibleDuplicate: softDuplicate.possibleDuplicate
          };
        })
    );

    return {
      replay,
      id: result.id,
      estado: result.estado,
      possibleDuplicate: Boolean(result.possibleDuplicate)
    };
  }
}
