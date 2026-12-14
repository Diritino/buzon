import {
  validateIdempotencyKey,
  validateSolicitudPayload
} from "../validators/solicitud.validator.js";

export function createSolicitudesController({ config, submissionQueueService }) {
  return {
    async createSolicitud(req, res, next) {
      try {
        const rawKey = req.get("Idempotency-Key") ?? req.body?.idempotencyKey;
        const idempotencyKey = validateIdempotencyKey(rawKey);
        const payload = validateSolicitudPayload(req.body, config.ciudadPorDefecto);

        const result = await submissionQueueService.submitSolicitud({
          payload,
          files: Array.isArray(req.files) ? req.files : [],
          idempotencyKey
        });

        const statusCode = result.replay ? 200 : 201;
        return res.status(statusCode).json({
          success: true,
          message: "Solicitud registrada correctamente.",
          data: {
            id: result.id,
            estado: result.estado
          }
        });
      } catch (error) {
        return next(error);
      }
    },

    async getNextIdPreview(_req, res, next) {
      try {
        const preview = await submissionQueueService.previewNextIdentifier();
        return res.status(200).json({
          success: true,
          data: preview
        });
      } catch (error) {
        return next(error);
      }
    }
  };
}
