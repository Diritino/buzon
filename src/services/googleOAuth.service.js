import crypto from "node:crypto";
import fs from "node:fs/promises";
import { google } from "googleapis";
import { AppError } from "../utils/AppError.js";
import { logger } from "../utils/logger.js";

export const GOOGLE_DRIVE_OAUTH_SCOPE = "https://www.googleapis.com/auth/drive.file";
const DEFAULT_STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 100;

function defaultOAuthClientFactory({ clientId, clientSecret, redirectUri }) {
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

function defaultDriveListFactory(authClient) {
  const drive = google.drive({ version: "v3", auth: authClient });
  return () =>
    drive.files.list({
      pageSize: 1,
      fields: "files(id)",
      spaces: "drive"
    });
}

/**
 * Servicio para el flujo OAuth 2.0 (servidor web) de Google Drive API v3.
 * Gestiona estado CSRF, intercambio de código y conservación segura del refresh_token sin exponer secretos.
 */
export class GoogleOAuthService {
  /**
   * @param {{
   *   clientId?: string,
   *   clientSecret?: string,
   *   redirectUri?: string,
   *   refreshToken?: string,
   *   envFilePath?: string | null,
   *   oauthClientFactory?: Function | null,
   *   driveCheckFactory?: Function | null,
   *   onRefreshTokenSaved?: Function | null,
   *   stateTtlMs?: number
   * }} options
   */
  constructor({
    clientId = "",
    clientSecret = "",
    redirectUri = "",
    refreshToken = "",
    envFilePath = null,
    oauthClientFactory = null,
    driveCheckFactory = null,
    onRefreshTokenSaved = null,
    stateTtlMs = DEFAULT_STATE_TTL_MS
  } = {}) {
    this.config = {
      clientId: String(clientId || "").trim(),
      clientSecret: String(clientSecret || "").trim(),
      redirectUri: String(redirectUri || "").trim(),
      refreshToken: String(refreshToken || "").trim()
    };
    this.envFilePath = envFilePath || null;
    this.oauthClientFactory = oauthClientFactory || defaultOAuthClientFactory;
    this.driveCheckFactory = driveCheckFactory || defaultDriveListFactory;
    this.onRefreshTokenSaved = onRefreshTokenSaved || null;
    this.stateTtlMs = Number.isFinite(stateTtlMs) && stateTtlMs > 0 ? stateTtlMs : DEFAULT_STATE_TTL_MS;
    this.pendingStates = new Map();
  }

  _assertOAuthConfigured() {
    if (!this.config.clientId || !this.config.clientSecret || !this.config.redirectUri) {
      throw new AppError(
        "La configuración OAuth 2.0 de Google Drive está incompleta.",
        503,
        "GOOGLE_OAUTH_NOT_CONFIGURED"
      );
    }

    let parsedUri;
    try {
      parsedUri = new URL(this.config.redirectUri);
    } catch {
      throw new AppError(
        "La URI de redirección OAuth 2.0 configurada no es válida.",
        500,
        "GOOGLE_OAUTH_INVALID_REDIRECT_URI"
      );
    }

    if (parsedUri.protocol !== "http:" && parsedUri.protocol !== "https:") {
      throw new AppError(
        "La URI de redirección OAuth 2.0 configurada no es válida.",
        500,
        "GOOGLE_OAUTH_INVALID_REDIRECT_URI"
      );
    }
  }

  _createOAuthClient() {
    this._assertOAuthConfigured();
    return this.oauthClientFactory({
      clientId: this.config.clientId,
      clientSecret: this.config.clientSecret,
      redirectUri: this.config.redirectUri
    });
  }

  _pruneExpiredStates(now = Date.now()) {
    for (const [stateKey, entry] of this.pendingStates.entries()) {
      if (entry.expiresAt <= now) {
        this.pendingStates.delete(stateKey);
      }
    }
  }

  _issueState() {
    const now = Date.now();
    this._pruneExpiredStates(now);

    while (this.pendingStates.size >= MAX_PENDING_STATES) {
      const oldestKey = this.pendingStates.keys().next().value;
      if (!oldestKey) break;
      this.pendingStates.delete(oldestKey);
    }

    const state = crypto.randomBytes(32).toString("base64url");
    this.pendingStates.set(state, {
      createdAt: now,
      expiresAt: now + this.stateTtlMs
    });
    return state;
  }

  _consumeState(rawState) {
    const now = Date.now();
    this._pruneExpiredStates(now);

    if (typeof rawState !== "string" || !rawState.trim()) {
      throw new AppError(
        "Parámetro state faltante o inválido. Inicia nuevamente la autorización.",
        403,
        "OAUTH_STATE_INVALID"
      );
    }

    const normalizedState = rawState.trim();
    const entry = this.pendingStates.get(normalizedState);
    if (!entry) {
      throw new AppError(
        "Parámetro state inválido o expirado. Inicia nuevamente la autorización.",
        403,
        "OAUTH_STATE_INVALID"
      );
    }

    // Estado de un solo uso para evitar reintentos/CSRF
    this.pendingStates.delete(normalizedState);

    if (entry.expiresAt <= now) {
      throw new AppError(
        "El parámetro state ha expirado. Inicia nuevamente la autorización.",
        403,
        "OAUTH_STATE_INVALID"
      );
    }
  }

  async _persistRefreshTokenToEnv(refreshToken) {
    if (!this.envFilePath) return false;
    if (/[\r\n\0]/.test(refreshToken)) {
      throw new AppError(
        "El refresh token recibido contiene caracteres inválidos.",
        502,
        "OAUTH_INVALID_TOKEN_FORMAT"
      );
    }

    let currentContent = "";
    try {
      currentContent = await fs.readFile(this.envFilePath, "utf8");
    } catch (err) {
      if (err?.code !== "ENOENT") {
        logger.warn("No se pudo leer el archivo .env para guardar GOOGLE_REFRESH_TOKEN", { error: err });
        return false;
      }
    }

    const eol = currentContent.includes("\r\n") ? "\r\n" : "\n";
    const newLine = `GOOGLE_REFRESH_TOKEN=${refreshToken}`;
    let updatedContent;

    if (/^GOOGLE_REFRESH_TOKEN=.*$/m.test(currentContent)) {
      updatedContent = currentContent.replace(/^GOOGLE_REFRESH_TOKEN=.*$/m, () => newLine);
    } else if (!currentContent) {
      updatedContent = `${newLine}${eol}`;
    } else {
      const separator = currentContent.endsWith("\n") ? "" : eol;
      updatedContent = `${currentContent}${separator}${newLine}${eol}`;
    }

    try {
      await fs.writeFile(this.envFilePath, updatedContent, "utf8");
      return true;
    } catch (err) {
      logger.warn("No se pudo escribir GOOGLE_REFRESH_TOKEN en el archivo .env", { error: err });
      return false;
    }
  }

  /**
   * Genera la URL de autorización OAuth 2.0 de Google con protección CSRF mediante state.
   * @returns {{ url: string }}
   */
  createAuthorizationUrl() {
    const oauth2Client = this._createOAuthClient();
    const state = this._issueState();

    const url = oauth2Client.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: [GOOGLE_DRIVE_OAUTH_SCOPE],
      state
    });

    logger.info("Iniciando flujo de autorización OAuth 2.0 con Google Drive");
    return { url };
  }

  /**
   * Procesa el callback OAuth 2.0: valida state, intercambia el código y conserva el refresh_token.
   * Nunca retorna ni registra tokens en logs o respuestas HTTP.
   * @param {{ code?: string, state?: string, error?: string }} params
   */
  async handleCallback({ code, state, error } = {}) {
    this._consumeState(state);

    if (error) {
      logger.warn("Autorización OAuth 2.0 denegada o cancelada", {
        oauthError: String(error).replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 64)
      });
      throw new AppError(
        "La autorización con Google Drive fue cancelada o rechazada.",
        400,
        "OAUTH_AUTHORIZATION_DENIED"
      );
    }

    if (typeof code !== "string" || !code.trim()) {
      throw new AppError(
        "Falta el código de autorización devuelto por Google.",
        400,
        "OAUTH_CODE_MISSING"
      );
    }

    const oauth2Client = this._createOAuthClient();
    let tokenResponse;
    try {
      tokenResponse = await oauth2Client.getToken(code.trim());
    } catch (err) {
      logger.error("Error al intercambiar el código de autorización por tokens OAuth", { error: err });
      throw new AppError(
        "No se pudo completar el intercambio del código de autorización con Google.",
        502,
        "OAUTH_TOKEN_EXCHANGE_FAILED"
      );
    }

    const tokens = tokenResponse?.tokens || {};
    if (typeof tokens.access_token !== "string" || !tokens.access_token.trim()) {
      logger.error("La respuesta de Google no incluyó un access_token válido");
      throw new AppError(
        "Google no devolvió un token de acceso válido.",
        502,
        "OAUTH_TOKEN_EXCHANGE_FAILED"
      );
    }

    const incomingRefreshToken =
      typeof tokens.refresh_token === "string" ? tokens.refresh_token.trim() : "";
    const hadExistingRefreshToken = Boolean(this.config.refreshToken);
    let refreshTokenUpdated = false;
    let persistedToEnv = false;

    if (incomingRefreshToken) {
      this.config.refreshToken = incomingRefreshToken;
      refreshTokenUpdated = true;
      persistedToEnv = await this._persistRefreshTokenToEnv(incomingRefreshToken);

      if (typeof this.onRefreshTokenSaved === "function") {
        await this.onRefreshTokenSaved(incomingRefreshToken);
      }
    } else {
      logger.warn("Google no devolvió un nuevo refresh_token; se conserva el valor existente", {
        hadExistingRefreshToken
      });
    }

    const hasRefreshToken = Boolean(this.config.refreshToken);

    logger.info("Intercambio OAuth 2.0 de Google Drive completado", {
      refreshTokenUpdated,
      hasRefreshToken,
      persistedToEnv
    });

    return {
      authorized: true,
      scope: tokens.scope || GOOGLE_DRIVE_OAUTH_SCOPE,
      refreshTokenUpdated,
      hasRefreshToken,
      persistedToEnv
    };
  }

  /**
   * Consulta el estado de autorización sin exponer secretos ni tokens.
   * @param {{ verifyDrive?: boolean }} options
   */
  async getAuthStatus({ verifyDrive = false } = {}) {
    const configured = Boolean(this.config.clientId && this.config.clientSecret && this.config.redirectUri);
    const hasRefreshToken = Boolean(this.config.refreshToken);

    const status = {
      configured,
      hasRefreshToken,
      scope: GOOGLE_DRIVE_OAUTH_SCOPE
    };

    if (verifyDrive) {
      if (!configured || !hasRefreshToken) {
        status.driveConnected = false;
      } else {
        try {
          const oauth2Client = this._createOAuthClient();
          oauth2Client.setCredentials({ refresh_token: this.config.refreshToken });
          const checkDrive = this.driveCheckFactory(oauth2Client);
          await checkDrive();
          status.driveConnected = true;
        } catch (err) {
          logger.warn("La verificación de conectividad con Google Drive falló", { error: err });
          status.driveConnected = false;
        }
      }
    }

    return status;
  }
}
