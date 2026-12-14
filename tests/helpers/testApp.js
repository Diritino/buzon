import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createEnvConfig } from "../../src/config/env.js";
import { createApp } from "../../src/app.js";
import { LocalDriveAdapter } from "../../src/services/localDriveAdapter.service.js";

export const VALID_JPEG_BUFFER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
export const VALID_PNG_BUFFER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
export const VALID_PDF_BUFFER = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");
export const FAKE_EXE_BUFFER = Buffer.from("MZ\x90\x00This is an executable");

export function buildValidSolicitudPayload(overrides = {}) {
  return {
    nombres: "Juan Carlos",
    apellidos: "Pérez Morales",
    cedula: "1710034065",
    correo: "juan.perez@ejemplo.com",
    telefono: "0991234567",
    ciudad: "San Miguel de los Bancos",
    edad: "32",
    sexo: "Masculino",
    area: "1-AGUA POTABLE Y ALCANTARILLADO",
    motivo: "Cambio de medidor",
    descripcion: "Solicito revisión por fuga persistente en el medidor de agua potable frente al parque central.",
    ...overrides
  };
}

export function buildFormData(fields = {}, files = []) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null) {
      form.append(key, String(value));
    }
  }
  for (const file of files) {
    const blob = new Blob([file.buffer], { type: file.mimeType });
    form.append(file.fieldName || "evidencias", blob, file.fileName);
  }
  return form;
}

export async function createTestServer({ storageAdapter = null, oauthService = null, configOverrides = {} } = {}) {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "buzon-test-"));
  const config = createEnvConfig({
    nodeEnv: "test",
    storageMode: "local",
    localStoragePath: tempDir,
    envFilePath: null,
    rateLimitMaxRequests: 1000,
    submitRateLimitMaxRequests: 1000,
    ...configOverrides
  });

  const adapter =
    storageAdapter ||
    new LocalDriveAdapter({
      baseDir: tempDir,
      rootFolderName: config.googleDrive.rootFolderName,
      excelFilename: config.excelFilename
    });

  const app = createApp({ config, storageAdapter: adapter, oauthService });

  const server = await new Promise((resolve) => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    app,
    server,
    baseUrl,
    tempDir,
    config,
    storageAdapter: adapter,
    async close() {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  };
}
