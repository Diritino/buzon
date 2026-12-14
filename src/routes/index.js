import { Router } from "express";
import { createHealthRouter } from "./health.routes.js";
import { createConfigRouter } from "./config.routes.js";
import { createSolicitudesRouter } from "./solicitudes.routes.js";
import { createAuthRouter } from "./auth.routes.js";

export function createApiV1Router({
  healthController,
  configController,
  solicitudesController,
  authController,
  adminAuthMiddleware,
  uploadMiddleware,
  submissionRateLimiter
}) {
  const router = Router();

  router.use("/health", createHealthRouter(healthController));
  router.use("/configuracion", createConfigRouter(configController));
  router.use(
    "/solicitudes",
    createSolicitudesRouter({
      solicitudesController,
      uploadMiddleware,
      submissionRateLimiter
    })
  );
  if (authController) {
    router.use(
      "/auth",
      createAuthRouter({
        authController,
        adminAuthMiddleware
      })
    );
  }

  return router;
}
