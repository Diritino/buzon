import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./utils/logger.js";

const app = createApp({ config: env });

const server = app.listen(env.port, env.host, () => {
  logger.info("Servidor Buzón Ciudadano iniciado", {
    host: env.host,
    port: env.port,
    nodeEnv: env.nodeEnv,
    storageMode: env.storageMode
  });
});

function gracefulShutdown(signal) {
  logger.info("Señal de cierre recibida; finalizando servidor HTTP", { signal });
  server.close(() => {
    logger.info("Servidor HTTP cerrado correctamente");
    process.exit(0);
  });

  setTimeout(() => {
    logger.warn("Tiempo de espera de cierre agotado; forzando salida");
    process.exit(1);
  }, 15000).unref();
}

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
