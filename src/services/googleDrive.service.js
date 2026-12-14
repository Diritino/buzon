import { Readable } from "node:stream";
import { google } from "googleapis";
import { AppError } from "../utils/AppError.js";

const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"];

function escapeDriveQueryValue(value) {
  return String(value || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/**
 * Servicio independiente para integración con Google Drive API v3.
 * No contiene credenciales reales ni de prueba; requiere configuración explícita por variables de entorno.
 */
export class GoogleDriveService {
  /**
   * @param {{
   *   rootFolderName?: string,
   *   rootFolderId?: string,
   *   excelFilename?: string,
   *   authType?: string,
   *   serviceAccountKeyFile?: string,
   *   clientEmail?: string,
   *   privateKey?: string,
   *   clientId?: string,
   *   clientSecret?: string,
   *   redirectUri?: string,
   *   refreshToken?: string
   * }} config
   */
  constructor(config = {}) {
    this.config = {
      rootFolderName: config.rootFolderName || "BuzonCiudadano",
      rootFolderId: (config.rootFolderId || "").trim(),
      excelFilename: config.excelFilename || "Quejas_ciudadano.xlsx",
      authType: (config.authType || "service_account").toLowerCase(),
      serviceAccountKeyFile: (config.serviceAccountKeyFile || "").trim(),
      clientEmail: (config.clientEmail || "").trim(),
      privateKey: (config.privateKey || "").trim(),
      clientId: (config.clientId || "").trim(),
      clientSecret: (config.clientSecret || "").trim(),
      redirectUri: (config.redirectUri || "").trim(),
      refreshToken: (config.refreshToken || "").trim()
    };
    this.drive = null;
  }

  /**
   * Inicializa y autentica el cliente de Google Drive API v3.
   */
  async authenticate() {
    if (this.drive) {
      return { authenticated: true, mode: "google" };
    }

    let authClient;
    if (this.config.authType === "oauth2") {
      if (!this.config.clientId || !this.config.clientSecret || !this.config.refreshToken) {
        throw new AppError(
          "La integración con Google Drive (OAuth2) aún no está configurada.",
          503,
          "GOOGLE_DRIVE_NOT_CONFIGURED"
        );
      }
      const oauth2Client = new google.auth.OAuth2(
        this.config.clientId,
        this.config.clientSecret,
        this.config.redirectUri || undefined
      );
      oauth2Client.setCredentials({ refresh_token: this.config.refreshToken });
      authClient = oauth2Client;
    } else if (this.config.serviceAccountKeyFile) {
      authClient = new google.auth.GoogleAuth({
        keyFile: this.config.serviceAccountKeyFile,
        scopes: DRIVE_SCOPES
      });
    } else if (this.config.clientEmail && this.config.privateKey) {
      authClient = new google.auth.JWT({
        email: this.config.clientEmail,
        key: this.config.privateKey,
        scopes: DRIVE_SCOPES
      });
    } else {
      throw new AppError(
        "La integración con Google Drive aún no cuenta con credenciales configuradas.",
        503,
        "GOOGLE_DRIVE_NOT_CONFIGURED"
      );
    }

    this.drive = google.drive({ version: "v3", auth: authClient });
    return { authenticated: true, mode: "google" };
  }

  async _ensureClient() {
    if (!this.drive) {
      await this.authenticate();
    }
    return this.drive;
  }

  /**
   * Verifica conectividad real contra Google Drive API v3 con las credenciales configuradas
   * sin exponer tokens ni secretos.
   * @returns {Promise<{ connected: boolean, mode: string, authType: string }>}
   */
  async verifyConnection() {
    const drive = await this._ensureClient();
    try {
      await drive.files.list({
        pageSize: 1,
        fields: "files(id)",
        spaces: "drive"
      });
      return {
        connected: true,
        mode: "google",
        authType: this.config.authType
      };
    } catch {
      throw new AppError(
        "No se pudo verificar la conexión con Google Drive API v3.",
        503,
        "GOOGLE_DRIVE_CONNECTION_FAILED"
      );
    }
  }

  async findFolder(name, parentId = null) {
    const drive = await this._ensureClient();
    const safeName = escapeDriveQueryValue(name);
    const parentClause = parentId
      ? ` and '${escapeDriveQueryValue(parentId)}' in parents`
      : " and 'root' in parents";

    const query =
      `name = '${safeName}' and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false${parentClause}`;

    const response = await drive.files.list({
      q: query,
      fields: "files(id, name)",
      spaces: "drive",
      pageSize: 5
    });

    const folder = response.data.files?.[0];
    return folder ? { id: folder.id, name: folder.name } : null;
  }

  async createFolder(name, parentId = null) {
    const drive = await this._ensureClient();
    const requestBody = {
      name,
      mimeType: DRIVE_FOLDER_MIME
    };
    if (parentId) {
      requestBody.parents = [parentId];
    }

    const response = await drive.files.create({
      requestBody,
      fields: "id, name"
    });
    return { id: response.data.id, name: response.data.name };
  }

  async ensureFolder(name, parentId = null) {
    const existing = await this.findFolder(name, parentId);
    if (existing) return existing;
    return this.createFolder(name, parentId);
  }

  /**
   * Asegura la estructura BuzonCiudadano/<year>/Evidencias en Google Drive.
   * @param {number|string} year
   */
  async ensureYearStructure(year) {
    await this._ensureClient();

    let rootFolderId = this.config.rootFolderId;
    if (!rootFolderId) {
      const rootFolder = await this.ensureFolder(this.config.rootFolderName, null);
      rootFolderId = rootFolder.id;
    }

    const yearFolder = await this.ensureFolder(String(year), rootFolderId);
    const evidencesFolder = await this.ensureFolder("Evidencias", yearFolder.id);

    return {
      rootFolderId,
      yearFolderId: yearFolder.id,
      evidencesFolderId: evidencesFolder.id
    };
  }

  async findExcelFile(yearFolderId) {
    const drive = await this._ensureClient();
    const safeName = escapeDriveQueryValue(this.config.excelFilename);
    const safeParent = escapeDriveQueryValue(yearFolderId);

    const response = await drive.files.list({
      q: `name = '${safeName}' and '${safeParent}' in parents and trashed = false`,
      fields: "files(id, name, modifiedTime, headRevisionId, md5Checksum)",
      spaces: "drive",
      pageSize: 5
    });

    const file = response.data.files?.[0];
    if (!file) return null;

    return {
      fileId: file.id,
      name: file.name,
      version: file.headRevisionId || file.md5Checksum || file.modifiedTime || null
    };
  }

  async createExcelFile(yearFolderId, buffer) {
    const drive = await this._ensureClient();
    const response = await drive.files.create({
      requestBody: {
        name: this.config.excelFilename,
        parents: [yearFolderId],
        mimeType: EXCEL_MIME
      },
      media: {
        mimeType: EXCEL_MIME,
        body: Readable.from(buffer)
      },
      fields: "id, name, modifiedTime, headRevisionId, md5Checksum"
    });

    return {
      fileId: response.data.id,
      name: response.data.name,
      version:
        response.data.headRevisionId ||
        response.data.md5Checksum ||
        response.data.modifiedTime ||
        null
    };
  }

  async downloadExcelFile(fileId) {
    const drive = await this._ensureClient();
    const metaResp = await drive.files.get({
      fileId,
      fields: "id, modifiedTime, headRevisionId, md5Checksum"
    });

    const dataResp = await drive.files.get(
      { fileId, alt: "media" },
      { responseType: "stream" }
    );

    const buffer = await streamToBuffer(dataResp.data);
    const version =
      metaResp.data.headRevisionId ||
      metaResp.data.md5Checksum ||
      metaResp.data.modifiedTime ||
      null;

    return { buffer, version };
  }

  /**
   * Actualiza el archivo Excel existente por su ID verificando previamente la versión esperada.
   */
  async updateExcelFile(fileId, buffer, expectedVersion = null) {
    const drive = await this._ensureClient();

    if (expectedVersion) {
      const metaResp = await drive.files.get({
        fileId,
        fields: "id, modifiedTime, headRevisionId, md5Checksum"
      });
      const currentVersion =
        metaResp.data.headRevisionId ||
        metaResp.data.md5Checksum ||
        metaResp.data.modifiedTime ||
        null;

      if (currentVersion && currentVersion !== expectedVersion) {
        throw new AppError(
          "El archivo Excel en Google Drive cambió externamente durante la actualización.",
          409,
          "EXCEL_VERSION_CONFLICT"
        );
      }
    }

    const response = await drive.files.update({
      fileId,
      media: {
        mimeType: EXCEL_MIME,
        body: Readable.from(buffer)
      },
      fields: "id, modifiedTime, headRevisionId, md5Checksum"
    });

    return {
      fileId: response.data.id,
      version:
        response.data.headRevisionId ||
        response.data.md5Checksum ||
        response.data.modifiedTime ||
        null
    };
  }

  async uploadEvidence(evidencesFolderId, fileName, mimeType, buffer) {
    const drive = await this._ensureClient();
    const response = await drive.files.create({
      requestBody: {
        name: fileName,
        parents: [evidencesFolderId]
      },
      media: {
        mimeType,
        body: Readable.from(buffer)
      },
      fields: "id, name, webViewLink"
    });

    const fileId = response.data.id;
    const webViewLink = response.data.webViewLink || `https://drive.google.com/file/d/${fileId}/view`;

    return {
      fileId,
      fileName: response.data.name,
      webViewLink
    };
  }

  async getEvidenceLink(fileId) {
    const drive = await this._ensureClient();
    const response = await drive.files.get({
      fileId,
      fields: "id, webViewLink"
    });
    return response.data.webViewLink || `https://drive.google.com/file/d/${fileId}/view`;
  }

  async deleteFile(fileId) {
    const drive = await this._ensureClient();
    await drive.files.delete({ fileId });
  }
}
