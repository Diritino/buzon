import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { AppError } from "../utils/AppError.js";

/**
 * Adaptador de almacenamiento local que replica exactamente la estructura de Google Drive:
 * <baseDir>/<rootFolderName>/<year>/Quejas_ciudadano.xlsx
 * <baseDir>/<rootFolderName>/<year>/Evidencias/<QUE-YYYY-NNNNN.ext>
 *
 * Implementa el mismo contrato que GoogleDriveService para pruebas automatizadas
 * y operación local sin credenciales reales de Google.
 */
export class LocalDriveAdapter {
  /**
   * @param {{ baseDir: string, rootFolderName?: string, excelFilename?: string }} options
   */
  constructor({
    baseDir,
    rootFolderName = "BuzonCiudadano",
    excelFilename = "Quejas_ciudadano.xlsx"
  }) {
    this.baseDir = path.resolve(baseDir);
    this.rootFolderName = rootFolderName;
    this.excelFilename = excelFilename;
  }

  async authenticate() {
    await fs.mkdir(this.baseDir, { recursive: true });
    return { authenticated: true, mode: "local" };
  }

  async findFolder(name, parentPath = this.baseDir) {
    const targetPath = path.join(parentPath, name);
    try {
      const stat = await fs.stat(targetPath);
      if (stat.isDirectory()) {
        return { id: targetPath, name };
      }
      return null;
    } catch {
      return null;
    }
  }

  async createFolder(name, parentPath = this.baseDir) {
    const targetPath = path.join(parentPath, name);
    await fs.mkdir(targetPath, { recursive: true });
    return { id: targetPath, name };
  }

  async ensureFolder(name, parentPath) {
    const existing = await this.findFolder(name, parentPath);
    if (existing) return existing;
    return this.createFolder(name, parentPath);
  }

  /**
   * Garantiza la existencia de BuzonCiudadano/<year>/Evidencias.
   * @param {number|string} year
   */
  async ensureYearStructure(year) {
    await this.authenticate();
    const rootFolder = await this.ensureFolder(this.rootFolderName, this.baseDir);
    const yearFolder = await this.ensureFolder(String(year), rootFolder.id);
    const evidencesFolder = await this.ensureFolder("Evidencias", yearFolder.id);

    return {
      rootFolderId: rootFolder.id,
      yearFolderId: yearFolder.id,
      evidencesFolderId: evidencesFolder.id
    };
  }

  async _getFileVersion(filePath) {
    const data = await fs.readFile(filePath);
    const hash = crypto.createHash("sha256").update(data).digest("hex");
    return hash;
  }

  async findExcelFile(yearFolderId) {
    const excelPath = path.join(yearFolderId, this.excelFilename);
    try {
      const stat = await fs.stat(excelPath);
      if (!stat.isFile()) return null;
      const version = await this._getFileVersion(excelPath);
      return {
        fileId: excelPath,
        name: this.excelFilename,
        version
      };
    } catch {
      return null;
    }
  }

  async createExcelFile(yearFolderId, buffer) {
    const excelPath = path.join(yearFolderId, this.excelFilename);
    const tmpPath = `${excelPath}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, buffer);
    await fs.rename(tmpPath, excelPath);
    const version = await this._getFileVersion(excelPath);
    return {
      fileId: excelPath,
      name: this.excelFilename,
      version
    };
  }

  async downloadExcelFile(fileId) {
    const buffer = await fs.readFile(fileId);
    const version = crypto.createHash("sha256").update(buffer).digest("hex");
    return { buffer, version };
  }

  /**
   * Actualiza el mismo archivo Excel verificando la versión previa para evitar sobrescrituras.
   */
  async updateExcelFile(fileId, buffer, expectedVersion = null) {
    if (expectedVersion) {
      const currentVersion = await this._getFileVersion(fileId);
      if (currentVersion !== expectedVersion) {
        throw new AppError(
          "El archivo Excel fue modificado externamente durante la operación.",
          409,
          "EXCEL_VERSION_CONFLICT"
        );
      }
    }

    const tmpPath = `${fileId}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, buffer);
    await fs.rename(tmpPath, fileId);
    const version = await this._getFileVersion(fileId);
    return {
      fileId,
      version
    };
  }

  async uploadEvidence(evidencesFolderId, fileName, _mimeType, buffer) {
    const filePath = path.join(evidencesFolderId, fileName);
    await fs.writeFile(filePath, buffer);
    const relativeRef = path.relative(this.baseDir, filePath).replace(/\\/g, "/");
    return {
      fileId: filePath,
      fileName,
      webViewLink: `local-drive://${relativeRef}`
    };
  }

  async getEvidenceLink(fileId) {
    const relativeRef = path.relative(this.baseDir, fileId).replace(/\\/g, "/");
    return `local-drive://${relativeRef}`;
  }

  async deleteFile(fileId) {
    await fs.rm(fileId, { force: true });
  }
}
