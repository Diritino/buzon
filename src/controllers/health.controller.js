export function createHealthController({ config, submissionQueueService }) {
  return (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Servidor operativo.",
      data: {
        status: "ok",
        service: "buzon-ciudadano-backend",
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        storageMode: config.storageMode,
        queue: submissionQueueService.getQueueStatus()
      }
    });
  };
}
