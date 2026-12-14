/**
 * Configuración PM2 para despliegue en producción (Etapa 8).
 * CRÍTICO: Mantener instances: 1 y exec_mode: "fork" porque el bloqueo en memoria
 * del escritor único sobre Excel requiere un único proceso escritor.
 */
module.exports = {
  apps: [
    {
      name: "buzon-ciudadano-backend",
      script: "./src/server.js",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "512M",
      env_production: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: 3000
      }
    }
  ]
};
