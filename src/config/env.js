import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, "../..");

dotenv.config({ path: path.join(backendRoot, ".env") });

function toPositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseCorsOrigins(rawValue) {
  if (!rawValue || typeof rawValue !== "string") {
    return ["http://127.0.0.1:8080", "http://localhost:8080"];
  }
  return rawValue
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function createEnvConfig(overrides = {}) {
  const storageMode = (overrides.storageMode ?? process.env.STORAGE_MODE ?? "local").trim().toLowerCase();
  const localStorageRaw = overrides.localStoragePath ?? process.env.LOCAL_STORAGE_PATH ?? "./storage";
  const resolvedLocalStoragePath = path.isAbsolute(localStorageRaw)
    ? localStorageRaw
    : path.resolve(backendRoot, localStorageRaw);

  return {
    nodeEnv: overrides.nodeEnv ?? process.env.NODE_ENV ?? "development",
    port: toPositiveInt(overrides.port ?? process.env.PORT, 3000),
    host: overrides.host ?? process.env.HOST ?? "127.0.0.1",
    corsOrigins: overrides.corsOrigins ?? parseCorsOrigins(process.env.CORS_ORIGIN),
    rateLimitWindowMs: toPositiveInt(overrides.rateLimitWindowMs ?? process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    rateLimitMaxRequests: toPositiveInt(overrides.rateLimitMaxRequests ?? process.env.RATE_LIMIT_MAX_REQUESTS, 120),
    submitRateLimitWindowMs: toPositiveInt(
      overrides.submitRateLimitWindowMs ?? process.env.SUBMIT_RATE_LIMIT_WINDOW_MS,
      15 * 60 * 1000
    ),
    submitRateLimitMaxRequests: toPositiveInt(
      overrides.submitRateLimitMaxRequests ?? process.env.SUBMIT_RATE_LIMIT_MAX_REQUESTS,
      20
    ),
    municipioNombre: overrides.municipioNombre ?? process.env.MUNICIPIO_NOMBRE ?? "Municipio San Miguel de los Bancos",
    ciudadPorDefecto: overrides.ciudadPorDefecto ?? process.env.CIUDAD_POR_DEFECTO ?? "San Miguel de los Bancos",
    timezone: overrides.timezone ?? process.env.APP_TIMEZONE ?? "America/Guayaquil",
    idPrefix: overrides.idPrefix ?? process.env.ID_PREFIX ?? "QUE",
    excelFilename: overrides.excelFilename ?? process.env.EXCEL_FILENAME ?? "Quejas_ciudadano.xlsx",
    excelSheetName: overrides.excelSheetName ?? process.env.EXCEL_SHEET_NAME ?? "SolicitudesPendientes",
    maxFileSizeMb: toPositiveInt(overrides.maxFileSizeMb ?? process.env.MAX_FILE_SIZE_MB, 5),
    maxFilesPerSubmission: toPositiveInt(
      overrides.maxFilesPerSubmission ?? process.env.MAX_FILES_PER_SUBMISSION,
      5
    ),
    idempotencyTtlMinutes: toPositiveInt(
      overrides.idempotencyTtlMinutes ?? process.env.IDEMPOTENCY_TTL_MINUTES,
      60
    ),
    softDuplicateWindowMinutes: toPositiveInt(
      overrides.softDuplicateWindowMinutes ?? process.env.SOFT_DUPLICATE_WINDOW_MINUTES,
      10
    ),
    storageMode,
    localStoragePath: resolvedLocalStoragePath,
    envFilePath: overrides.envFilePath !== undefined ? overrides.envFilePath : path.join(backendRoot, ".env"),
    googleDrive: {
      rootFolderName:
        overrides.googleDriveRootFolderName ?? process.env.GOOGLE_DRIVE_ROOT_FOLDER_NAME ?? "BuzonCiudadano",
      rootFolderId: (overrides.googleDriveRootFolderId ?? process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID ?? "").trim(),
      authType: (overrides.googleAuthType ?? process.env.GOOGLE_AUTH_TYPE ?? "service_account").trim().toLowerCase(),
      serviceAccountKeyFile: (
        overrides.googleServiceAccountKeyFile ??
        process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE ??
        ""
      ).trim(),
      clientEmail: (overrides.googleClientEmail ?? process.env.GOOGLE_CLIENT_EMAIL ?? "").trim(),
      privateKey: (overrides.googlePrivateKey ?? process.env.GOOGLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
      clientId: (overrides.googleClientId ?? process.env.GOOGLE_CLIENT_ID ?? "").trim(),
      clientSecret: (overrides.googleClientSecret ?? process.env.GOOGLE_CLIENT_SECRET ?? "").trim(),
      redirectUri: (overrides.googleRedirectUri ?? process.env.GOOGLE_REDIRECT_URI ?? "").trim(),
      refreshToken: (overrides.googleRefreshToken ?? process.env.GOOGLE_REFRESH_TOKEN ?? "").trim()
    },
    adminApiToken: (overrides.adminApiToken ?? process.env.ADMIN_API_TOKEN ?? "").trim()
  };
}

export const env = createEnvConfig();
