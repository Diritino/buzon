import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { createEnvConfig } from "../src/config/env.js";
import { GoogleDriveService } from "../src/services/googleDrive.service.js";
import { ExcelService } from "../src/services/excel.service.js";

function createInMemoryFakeDriveClient() {
  let seq = 1;
  const items = new Map();

  function matchQuery(item, q) {
    if (item.trashed) return false;
    const nameMatch = q.match(/name = '([^']+)'/);
    if (nameMatch && item.name !== nameMatch[1]) return false;

    const mimeMatch = q.match(/mimeType = '([^']+)'/);
    if (mimeMatch && item.mimeType !== mimeMatch[1]) return false;

    if (q.includes("'root' in parents")) {
      if (item.parents && item.parents.length > 0) return false;
    } else {
      const parentMatch = q.match(/'([^']+)' in parents/);
      if (parentMatch && !(item.parents || []).includes(parentMatch[1])) return false;
    }
    return true;
  }

  return {
    items,
    files: {
      async list({ q = "" } = {}) {
        const files = [];
        for (const item of items.values()) {
          if (!q || matchQuery(item, q)) {
            files.push({
              id: item.id,
              name: item.name,
              modifiedTime: item.modifiedTime,
              headRevisionId: item.headRevisionId,
              md5Checksum: item.md5Checksum
            });
          }
        }
        return { data: { files } };
      },
      async create({ requestBody, media }) {
        const id = `drive-id-${seq++}`;
        let contentBuffer = null;
        if (media?.body) {
          const chunks = [];
          for await (const c of media.body) chunks.push(Buffer.from(c));
          contentBuffer = Buffer.concat(chunks);
        }
        const item = {
          id,
          name: requestBody.name,
          mimeType: requestBody.mimeType,
          parents: requestBody.parents || [],
          contentBuffer,
          headRevisionId: "rev-1",
          trashed: false
        };
        items.set(id, item);
        return { data: { ...item } };
      },
      async get({ fileId, alt }) {
        const item = items.get(fileId);
        if (!item) throw new Error("Not found");
        if (alt === "media") {
          return {
            data: (async function* () {
              yield item.contentBuffer;
            })()
          };
        }
        return {
          data: {
            id: item.id,
            headRevisionId: item.headRevisionId
          }
        };
      },
      async update({ fileId, media }) {
        const item = items.get(fileId);
        if (!item) throw new Error("Not found");
        const chunks = [];
        for await (const c of media.body) chunks.push(Buffer.from(c));
        item.contentBuffer = Buffer.concat(chunks);
        item.headRevisionId = `rev-${Number(item.headRevisionId.split("-")[1]) + 1}`;
        return {
          data: {
            id: item.id,
            headRevisionId: item.headRevisionId
          }
        };
      }
    }
  };
}

test("1. GoogleDriveService con OAuth2 autentica y verifica conexión sin exponer secretos", async () => {
  const driveService = new GoogleDriveService({
    authType: "oauth2",
    clientId: "client-id",
    clientSecret: "secret-should-not-leak",
    redirectUri: "http://127.0.0.1:3000/api/v1/auth/google/callback",
    refreshToken: "refresh-token-should-not-leak"
  });

  const authRes = await driveService.authenticate();
  assert.deepEqual(authRes, { authenticated: true, mode: "google" });

  // Simular fallo de red/token en verifyConnection
  driveService.drive = {
    files: {
      async list() {
        throw new Error("invalid_grant refresh-token-should-not-leak");
      }
    }
  };

  await assert.rejects(
    () => driveService.verifyConnection(),
    (err) =>
      err.statusCode === 503 &&
      err.code === "GOOGLE_DRIVE_CONNECTION_FAILED" &&
      !err.message.includes("refresh-token-should-not-leak")
  );
});

test("2. GoogleDriveService crea BuzonCiudadano/2026/Evidencias y no duplica carpetas ni Excel en llamadas repetidas", async () => {
  const fakeDrive = createInMemoryFakeDriveClient();
  const driveService = new GoogleDriveService({
    authType: "oauth2",
    rootFolderName: "BuzonCiudadano",
    excelFilename: "Quejas_ciudadano.xlsx"
  });
  driveService.drive = fakeDrive;

  const conn = await driveService.verifyConnection();
  assert.deepEqual(conn, { connected: true, mode: "google", authType: "oauth2" });

  const s1 = await driveService.ensureYearStructure(2026);
  const s2 = await driveService.ensureYearStructure(2026);
  assert.deepEqual(s1, s2);
  assert.equal(fakeDrive.items.size, 3);

  const excelService = new ExcelService();
  const initialBuffer = await excelService.createInitialWorkbookBuffer();
  const created = await driveService.createExcelFile(s1.yearFolderId, initialBuffer);
  assert.equal(created.name, "Quejas_ciudadano.xlsx");

  const found = await driveService.findExcelFile(s1.yearFolderId);
  assert.equal(found.fileId, created.fileId);

  const downloaded = await driveService.downloadExcelFile(found.fileId);
  const loaded = await excelService.loadWorkbookAndIds(downloaded.buffer);
  assert.equal(loaded.worksheet.name, "SolicitudesPendientes");
  assert.deepEqual(loaded.existingIds, []);

  const updated = await driveService.updateExcelFile(found.fileId, downloaded.buffer, downloaded.version);
  assert.equal(updated.fileId, created.fileId);
  assert.equal(updated.version, "rev-2");
});

test("3. Producción bloquea almacenamiento local si STORAGE_MODE no es google", () => {
  const prodLocalConfig = createEnvConfig({
    nodeEnv: "production",
    storageMode: "local",
    envFilePath: null
  });

  assert.throws(
    () => createApp({ config: prodLocalConfig }),
    (err) => err.statusCode === 500 && err.code === "LOCAL_STORAGE_FORBIDDEN_IN_PRODUCTION"
  );
});
