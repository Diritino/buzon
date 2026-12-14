import express from "express";
import helmet from "helmet";
import { env as defaultEnv } from "./config/env.js";
import { createCorsMiddleware } from "./middlewares/cors.middleware.js";
import {
  createGeneralRateLimiter,
  createSubmissionRateLimiter
} from "./middlewares/rateLimiter.js";
import { createUploadMiddleware } from "./middlewares/upload.middleware.js";
import { createAdminAuthMiddleware } from "./middlewares/adminAuth.middleware.js";
import { createErrorHandler, notFoundHandler } from "./middlewares/errorHandler.js";
import { LocalDriveAdapter } from "./services/localDriveAdapter.service.js";
import { GoogleDriveService } from "./services/googleDrive.service.js";
import { GoogleOAuthService } from "./services/googleOAuth.service.js";
import { ExcelService } from "./services/excel.service.js";
import { IdentifierService } from "./services/identifier.service.js";
import { EvidenceService } from "./services/evidence.service.js";
import { IdempotencyService } from "./services/idempotency.service.js";
import { SubmissionQueueService } from "./services/submissionQueue.service.js";
import { createHealthController } from "./controllers/health.controller.js";
import { createConfigController } from "./controllers/config.controller.js";
import { createSolicitudesController } from "./controllers/solicitudes.controller.js";
import { createAuthController } from "./controllers/auth.controller.js";
import { createApiV1Router } from "./routes/index.js";
import { AppError } from "./utils/AppError.js";

function buildDefaultStorageAdapter(config) {
  if (config.nodeEnv === "production" && config.storageMode !== "google") {
    throw new AppError(
      "En entorno de producción está prohibido utilizar almacenamiento local; configure STORAGE_MODE=google.",
      500,
      "LOCAL_STORAGE_FORBIDDEN_IN_PRODUCTION"
    );
  }
  if (config.storageMode === "google") {
    return new GoogleDriveService({
      ...config.googleDrive,
      excelFilename: config.excelFilename
    });
  }
  if (config.storageMode === "local") {
    return new LocalDriveAdapter({
      baseDir: config.localStoragePath,
      rootFolderName: config.googleDrive.rootFolderName,
      excelFilename: config.excelFilename
    });
  }
  throw new AppError(
    `STORAGE_MODE inválido: ${config.storageMode}. Valores permitidos: "local" o "google".`,
    500,
    "INVALID_STORAGE_MODE"
  );
}

/**
 * Crea y configura la instancia de Express con inyección opcional para pruebas.
 * @param {{ config?: object, storageAdapter?: object, oauthService?: object }} options
 */
export function createApp({ config = defaultEnv, storageAdapter = null, oauthService = null } = {}) {
  const app = express();
  app.disable("x-powered-by");

  if (config.nodeEnv === "production") {
    app.set("trust proxy", 1);
  }

  const resolvedStorageAdapter = storageAdapter || buildDefaultStorageAdapter(config);
  const excelService = new ExcelService({ sheetName: config.excelSheetName });
  const identifierService = new IdentifierService({ prefix: config.idPrefix });
  const evidenceService = new EvidenceService({
    maxFileSizeMb: config.maxFileSizeMb,
    maxFilesPerSubmission: config.maxFilesPerSubmission
  });
  const idempotencyService = new IdempotencyService({
    ttlMinutes: config.idempotencyTtlMinutes,
    softDuplicateWindowMinutes: config.softDuplicateWindowMinutes
  });
  const submissionQueueService = new SubmissionQueueService({
    storageAdapter: resolvedStorageAdapter,
    excelService,
    identifierService,
    evidenceService,
    idempotencyService,
    timezone: config.timezone
  });

  app.use(helmet());
  app.use(createCorsMiddleware(config));
  app.use(createGeneralRateLimiter(config));
  app.use(express.json({ limit: "256kb" }));
  app.use(express.urlencoded({ extended: false, limit: "256kb" }));

  const googleOAuthService =
    oauthService ||
    new GoogleOAuthService({
      clientId: config.googleDrive?.clientId,
      clientSecret: config.googleDrive?.clientSecret,
      redirectUri: config.googleDrive?.redirectUri,
      refreshToken: config.googleDrive?.refreshToken,
      envFilePath: config.envFilePath,
      onRefreshTokenSaved: (newRefreshToken) => {
        if (config.googleDrive) {
          config.googleDrive.refreshToken = newRefreshToken;
        }
        process.env.GOOGLE_REFRESH_TOKEN = newRefreshToken;
        if (resolvedStorageAdapter?.config?.authType === "oauth2") {
          resolvedStorageAdapter.config.refreshToken = newRefreshToken;
          resolvedStorageAdapter.drive = null;
        }
      }
    });

  const healthController = createHealthController({ config, submissionQueueService });
  const configController = createConfigController({ config });
  const solicitudesController = createSolicitudesController({ config, submissionQueueService });
  const authController = createAuthController({ googleOAuthService });
  const adminAuthMiddleware = createAdminAuthMiddleware(config);
  const uploadMiddleware = createUploadMiddleware(config);
  const submissionRateLimiter = createSubmissionRateLimiter(config);

  app.use(
    "/api/v1",
    createApiV1Router({
      healthController,
      configController,
      solicitudesController,
      authController,
      adminAuthMiddleware,
      uploadMiddleware,
      submissionRateLimiter
    })
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(config));

  app.locals.services = {
    config,
    storageAdapter: resolvedStorageAdapter,
    googleOAuthService,
    excelService,
    identifierService,
    evidenceService,
    idempotencyService,
    submissionQueueService
  };

  return app;
}
