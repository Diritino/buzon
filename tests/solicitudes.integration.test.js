import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { v4 as uuidv4 } from "uuid";
import { LocalDriveAdapter } from "../src/services/localDriveAdapter.service.js";
import { GoogleDriveService } from "../src/services/googleDrive.service.js";
import { getEcuadorDateParts } from "../src/utils/dateTime.js";
import {
  FAKE_EXE_BUFFER,
  VALID_JPEG_BUFFER,
  VALID_PDF_BUFFER,
  VALID_PNG_BUFFER,
  buildFormData,
  buildValidSolicitudPayload,
  createTestServer
} from "./helpers/testApp.js";

const CURRENT_YEAR = getEcuadorDateParts(new Date(), "America/Guayaquil").year;

async function readExcelRows(tempDir, year = CURRENT_YEAR) {
  const excelPath = path.join(tempDir, "BuzonCiudadano", String(year), "Quejas_ciudadano.xlsx");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(excelPath);
  const ws = workbook.getWorksheet("SolicitudesPendientes");
  const rows = [];
  for (let r = 2; r <= ws.rowCount; r += 1) {
    const row = ws.getRow(r);
    const id = row.getCell(1).value;
    if (!id) continue;
    rows.push({
      id: String(row.getCell(1).value),
      fecha: String(row.getCell(2).value),
      hora: String(row.getCell(3).value),
      nombres: String(row.getCell(4).value),
      apellidos: String(row.getCell(5).value),
      cedula: String(row.getCell(6).value),
      correo: String(row.getCell(7).value),
      telefono: String(row.getCell(8).value),
      ciudad: String(row.getCell(9).value),
      edad: Number(row.getCell(10).value),
      sexo: String(row.getCell(11).value),
      area: String(row.getCell(12).value),
      motivo: String(row.getCell(13).value),
      descripcion: String(row.getCell(14).value),
      evidencia: String(row.getCell(15).value),
      estado: String(row.getCell(16).value)
    });
  }
  return rows;
}

test("1. Registro correcto de solicitud con múltiples evidencias y consulta de health/configuración/next-id", async (t) => {
  const ctx = await createTestServer();
  t.after(() => ctx.close());

  const healthResp = await fetch(`${ctx.baseUrl}/api/v1/health`);
  assert.equal(healthResp.status, 200);
  const healthJson = await healthResp.json();
  assert.equal(healthJson.success, true);
  assert.equal(healthJson.data.storageMode, "local");

  const configResp = await fetch(`${ctx.baseUrl}/api/v1/configuracion`);
  assert.equal(configResp.status, 200);
  const configJson = await configResp.json();
  assert.ok(configJson.data.areasMotivos["1-AGUA POTABLE Y ALCANTARILLADO"]);

  const nextIdBefore = await (await fetch(`${ctx.baseUrl}/api/v1/solicitudes/next-id`)).json();
  assert.equal(nextIdBefore.data.nextId, `QUE-${CURRENT_YEAR}-00001`);
  assert.equal(nextIdBefore.data.reserved, false);

  const form = buildFormData(buildValidSolicitudPayload(), [
    { fileName: "foto.jpg", mimeType: "image/jpeg", buffer: VALID_JPEG_BUFFER },
    { fileName: "respaldo.pdf", mimeType: "application/pdf", buffer: VALID_PDF_BUFFER }
  ]);

  const submitResp = await fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
    method: "POST",
    headers: { "Idempotency-Key": uuidv4() },
    body: form
  });
  assert.equal(submitResp.status, 201);
  const submitJson = await submitResp.json();
  assert.deepEqual(submitJson, {
    success: true,
    message: "Solicitud registrada correctamente.",
    data: {
      id: `QUE-${CURRENT_YEAR}-00001`,
      estado: "recibida"
    }
  });

  const rows = await readExcelRows(ctx.tempDir);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, `QUE-${CURRENT_YEAR}-00001`);
  assert.equal(rows[0].estado, "recibida");
  assert.ok(rows[0].evidencia.includes(`QUE-${CURRENT_YEAR}-00001_1.jpg`));
  assert.ok(rows[0].evidencia.includes(`QUE-${CURRENT_YEAR}-00001_2.pdf`));
  assert.equal(rows[0].evidencia.includes("base64"), false);

  const evidencesDir = path.join(ctx.tempDir, "BuzonCiudadano", String(CURRENT_YEAR), "Evidencias");
  const savedFiles = await fs.readdir(evidencesDir);
  assert.deepEqual(savedFiles.sort(), [
    `QUE-${CURRENT_YEAR}-00001_1.jpg`,
    `QUE-${CURRENT_YEAR}-00001_2.pdf`
  ]);
});

test("2 y 3. Validación de campos obligatorios y rechazo de archivos no permitidos", async (t) => {
  const ctx = await createTestServer();
  t.after(() => ctx.close());

  // Campos faltantes / inválidos
  const badForm = buildFormData({ nombres: "A", cedula: "1234567890" });
  const badResp = await fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
    method: "POST",
    body: badForm
  });
  assert.equal(badResp.status, 400);
  const badJson = await badResp.json();
  assert.equal(badJson.success, false);
  assert.equal(badJson.code, "VALIDATION_ERROR");

  // Archivo ejecutable disfrazado de JPG (magic bytes MZ)
  const spoofedForm = buildFormData(buildValidSolicitudPayload(), [
    { fileName: "falso.jpg", mimeType: "image/jpeg", buffer: FAKE_EXE_BUFFER }
  ]);
  const spoofedResp = await fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
    method: "POST",
    body: spoofedForm
  });
  assert.equal(spoofedResp.status, 400);
  const spoofedJson = await spoofedResp.json();
  assert.equal(spoofedJson.code, "FILE_CONTENT_MISMATCH");

  // Extensión peligrosa (.exe)
  const exeForm = buildFormData(buildValidSolicitudPayload(), [
    { fileName: "malware.exe", mimeType: "application/octet-stream", buffer: FAKE_EXE_BUFFER }
  ]);
  const exeResp = await fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
    method: "POST",
    body: exeForm
  });
  assert.equal(exeResp.status, 400);
  const exeJson = await exeResp.json();
  assert.equal(exeJson.code, "DANGEROUS_FILE_TYPE");
});

test("4 y 5. Prevención de solicitudes duplicadas por reintentos (Idempotency-Key)", async (t) => {
  const ctx = await createTestServer();
  t.after(() => ctx.close());

  const idemKey = uuidv4();
  const payload = buildValidSolicitudPayload();

  const firstResp = await fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
    method: "POST",
    headers: { "Idempotency-Key": idemKey },
    body: buildFormData(payload, [
      { fileName: "ev.png", mimeType: "image/png", buffer: VALID_PNG_BUFFER }
    ])
  });
  assert.equal(firstResp.status, 201);
  const firstJson = await firstResp.json();

  // Reintento por falla de red con la misma Idempotency-Key
  const retryResp = await fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
    method: "POST",
    headers: { "Idempotency-Key": idemKey },
    body: buildFormData(payload, [
      { fileName: "ev.png", mimeType: "image/png", buffer: VALID_PNG_BUFFER }
    ])
  });
  assert.equal(retryResp.status, 200);
  const retryJson = await retryResp.json();
  assert.equal(retryJson.data.id, firstJson.data.id);

  const rows = await readExcelRows(ctx.tempDir);
  assert.equal(rows.length, 1);
});

test("6, 7 y 8. Solicitudes consecutivas, simultáneas y conservación íntegra de registros anteriores", async (t) => {
  const ctx = await createTestServer();
  t.after(() => ctx.close());

  // Dos envíos consecutivos legítimos del mismo ciudadano
  const seq1 = await fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
    method: "POST",
    headers: { "Idempotency-Key": uuidv4() },
    body: buildFormData(buildValidSolicitudPayload({ nombres: "Ciudadano Uno" }))
  });
  assert.equal(seq1.status, 201);

  const seq2 = await fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
    method: "POST",
    headers: { "Idempotency-Key": uuidv4() },
    body: buildFormData(
      buildValidSolicitudPayload({
        nombres: "Ciudadano Uno",
        descripcion: "Segunda queja legítima del mismo ciudadano sobre alumbrado y mantenimiento."
      })
    )
  });
  assert.equal(seq2.status, 201);

  // 8 envíos simultáneos concurrentes
  const labels = ["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho"];
  const concurrentPromises = labels.map((label, idx) =>
    fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
      method: "POST",
      headers: { "Idempotency-Key": uuidv4() },
      body: buildFormData(
        buildValidSolicitudPayload({
          nombres: `Concurrente ${label}`,
          descripcion: `Solicitud concurrente número ${idx + 1} para verificar exclusividad del escritor Excel.`
        }),
        idx % 2 === 0
          ? [{ fileName: `foto-${idx}.jpg`, mimeType: "image/jpeg", buffer: VALID_JPEG_BUFFER }]
          : []
      )
    })
  );

  const concurrentResponses = await Promise.all(concurrentPromises);
  const concurrentIds = [];
  for (const res of concurrentResponses) {
    assert.equal(res.status, 201);
    const json = await res.json();
    concurrentIds.push(json.data.id);
  }

  // Verificar 10 filas totales en Excel, sin repetidos ni pérdida de filas anteriores
  const rows = await readExcelRows(ctx.tempDir);
  assert.equal(rows.length, 10);

  const allIds = rows.map((r) => r.id);
  assert.equal(new Set(allIds).size, 10);
  assert.equal(rows[0].id, `QUE-${CURRENT_YEAR}-00001`);
  assert.equal(rows[0].nombres, "Ciudadano Uno");
  assert.equal(rows[1].id, `QUE-${CURRENT_YEAR}-00002`);
  assert.equal(rows[9].id, `QUE-${CURRENT_YEAR}-00010`);
  for (const id of concurrentIds) {
    assert.ok(allIds.includes(id));
  }
});

test("9. Recuperación ante errores de escritura: conserva el Excel intacto y elimina evidencias huérfanas", async (t) => {
  class FailingWriteAdapter extends LocalDriveAdapter {
    constructor(opts) {
      super(opts);
      this.failNextExcelUpdate = false;
    }

    async updateExcelFile(fileId, buffer, expectedVersion) {
      if (this.failNextExcelUpdate) {
        throw new Error("Simulated write failure on Google Drive");
      }
      return super.updateExcelFile(fileId, buffer, expectedVersion);
    }
  }

  const ctx = await createTestServer();
  t.after(() => ctx.close());

  const failingAdapter = new FailingWriteAdapter({
    baseDir: ctx.tempDir,
    rootFolderName: ctx.config.googleDrive.rootFolderName,
    excelFilename: ctx.config.excelFilename
  });

  // Crear servidor que comparte el mismo tempDir con failingAdapter
  const { createApp } = await import("../src/app.js");
  const app = createApp({ config: ctx.config, storageAdapter: failingAdapter });
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  t.after(() => new Promise((resolve) => srv.close(resolve)));
  const url = `http://127.0.0.1:${srv.address().port}`;

  // 1. Primer registro exitoso
  const okResp = await fetch(`${url}/api/v1/solicitudes`, {
    method: "POST",
    headers: { "Idempotency-Key": uuidv4() },
    body: buildFormData(buildValidSolicitudPayload({ nombres: "Registro Previo Intacto" }))
  });
  assert.equal(okResp.status, 201);

  // 2. Activar fallo al actualizar Excel tras haber subido evidencia
  failingAdapter.failNextExcelUpdate = true;
  const failKey = uuidv4();
  const failResp = await fetch(`${url}/api/v1/solicitudes`, {
    method: "POST",
    headers: { "Idempotency-Key": failKey },
    body: buildFormData(buildValidSolicitudPayload({ nombres: "Registro Fallido" }), [
      { fileName: "huerfana.jpg", mimeType: "image/jpeg", buffer: VALID_JPEG_BUFFER }
    ])
  });
  assert.equal(failResp.status, 503);

  // Verificar que NO quedaron archivos huérfanos en Evidencias/
  const evidencesDir = path.join(ctx.tempDir, "BuzonCiudadano", String(CURRENT_YEAR), "Evidencias");
  const filesAfterRollback = await fs.readdir(evidencesDir);
  assert.deepEqual(filesAfterRollback, []);

  // Verificar que el Excel conserva exactamente el registro anterior
  const rowsAfterFail = await readExcelRows(ctx.tempDir);
  assert.equal(rowsAfterFail.length, 1);
  assert.equal(rowsAfterFail[0].nombres, "Registro Previo Intacto");

  // 3. Reintentar con la MISMA Idempotency-Key tras recuperar el servicio -> debe completarse con éxito
  failingAdapter.failNextExcelUpdate = false;
  const recoveredResp = await fetch(`${url}/api/v1/solicitudes`, {
    method: "POST",
    headers: { "Idempotency-Key": failKey },
    body: buildFormData(buildValidSolicitudPayload({ nombres: "Registro Recuperado" }), [
      { fileName: "recuperada.jpg", mimeType: "image/jpeg", buffer: VALID_JPEG_BUFFER }
    ])
  });
  assert.equal(recoveredResp.status, 201);
  const recoveredJson = await recoveredResp.json();
  assert.equal(recoveredJson.data.id, `QUE-${CURRENT_YEAR}-00002`);

  const rowsFinal = await readExcelRows(ctx.tempDir);
  assert.equal(rowsFinal.length, 2);
  assert.equal(rowsFinal[1].nombres, "Registro Recuperado");
});

test("10. Manejo seguro de fallos de Google Drive sin exponer credenciales ni rutas internas", async (t) => {
  const failingDriveAdapter = {
    async ensureYearStructure() {
      throw new Error("ECONNRESET secret_token_12345 C:\\internal\\path\\key.json");
    }
  };

  const ctx = await createTestServer({ storageAdapter: failingDriveAdapter });
  t.after(() => ctx.close());

  const resp = await fetch(`${ctx.baseUrl}/api/v1/solicitudes`, {
    method: "POST",
    body: buildFormData(buildValidSolicitudPayload())
  });
  assert.equal(resp.status, 503);
  const json = await resp.json();
  assert.equal(json.success, false);
  assert.equal(json.code, "STORAGE_ACCESS_ERROR");
  assert.equal(json.message.includes("secret_token"), false);
  assert.equal(json.message.includes("key.json"), false);

  // Además comprobar GoogleDriveService sin credenciales configuradas
  const unconfiguredDrive = new GoogleDriveService({});
  await assert.rejects(
    () => unconfiguredDrive.authenticate(),
    (err) => err.statusCode === 503 && err.code === "GOOGLE_DRIVE_NOT_CONFIGURED"
  );
});
