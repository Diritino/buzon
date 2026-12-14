import { Router } from "express";

export function createSolicitudesRouter({
  solicitudesController,
  uploadMiddleware,
  submissionRateLimiter
}) {
  const router = Router();

  router.get("/next-id", solicitudesController.getNextIdPreview);

  router.post(
    "/",
    submissionRateLimiter,
    uploadMiddleware,
    solicitudesController.createSolicitud
  );

  return router;
}
