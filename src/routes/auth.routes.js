import { Router } from "express";

export function createAuthRouter({ authController, adminAuthMiddleware }) {
  const router = Router();

  router.get("/google", authController.startGoogleAuth);
  router.get("/google/callback", authController.handleGoogleCallback);
  router.get("/google/status", adminAuthMiddleware, authController.getGoogleStatus);

  return router;
}
