import { Router } from "express";

export function createConfigRouter(configController) {
  const router = Router();
  router.get("/", configController);
  return router;
}
