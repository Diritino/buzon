import assert from "node:assert/strict";
import { v4 as uuidv4 } from "uuid";
import { createApp } from "../app.js";
import { env } from "../config/env.js";
import { ExcelService } from "../services/excel.service.js";
import { GoogleDriveService } from "../services/googleDrive.service.js";
import { getEcuadorDateParts } from "../utils/dateTime.js";

// Buffers válidos mínimos con firmas binarias reales (JPG, PNG, PDF) y archivo malicioso simulado
const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xd9
]);
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
  0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
]);
const VALID_PDF_BUFFER = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n"
);
const FAKE_EXE_AS_JPG = Buffer.from("MZ\x90\x00SimulatedInvalidExecutablePayload");

// Datos estrictamente sintéticos (no personales) con cédula ecuatoriana válida por algoritmo módulo 10
function buildSyntheticPayload(overrides = {}) {
  return {
    nombres: "Usuario Prueba",
    apellidos: "Sistema Buzon",
    cedula: "1710034065",
    correo: "pruebas.buzon@ejemplo.invalid",
    telefono: "0990000001",
    edad: "30",
    sexo: "Prefiero no especificar",
    consentimiento: "true",
    area: "1-AGUA POTABLE Y ALCANTARILLADO",
    motivo: "Cambio de medidor",
    descripcion: "Registro de prueba integral automatizada para verificar integracion real con Google Drive y ExcelJS.",
    ...overrides
  };
}

function buildMultipartBody(fields, file = null) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null) {
      form.append(key, String(value));
    }
  }
  if (file) {
    const blob = new Blob([file.buffer], { type: file.mimeType });
    form.append(file.fieldName || "archivoEvidencia", blob, file.fileName);
  }
  return form;
}

async function listFolderFiles(driveService, folderId) {
  const drive = await driveService._ensureClient();
  const safeParent = String(folderId).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const resp = await drive.files.list({
    q: `'${safeParent}' in parents and trashed = false`,
    fields: "files(id, name, mimeType, webViewLink, size)",
    spaces: "drive",
    pageSize: 100
  });
  return resp.data.files || [];
}

export async function runPhase3Integration() {
  assert.equal(env.storageMode, "google", "STORAGE_MODE debe estar en 'google' para la prueba real.");
  assert.equal(env.googleDrive.authType, "oauth2", "GOOGLE_AUTH_TYPE debe estar en 'oauth2'.");

  const app = createApp({ config: env });
  const server = await new Promise((resolve) => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const corsHeaders = {
    Origin: "http://127.0.0.1:8080",
    Accept: "application/json"
  };

  try {
    // 0. Verificar estado inicial del servidor y protección de tokens
    const healthResp = await fetch(`${baseUrl}/api/v1/health`, { headers: corsHeaders });
    assert.equal(healthResp.status, 200);
    const healthJson = await healthResp.json();
    assert.equal(healthJson.data.storageMode, "google");

    const authStatusResp = await fetch(`${baseUrl}/api/v1/auth/google/status`);
    assert.ok([401, 403, 503].includes(authStatusResp.status), "El endpoint de estado OAuth no debe ser público.");

    const { year } = getEcuadorDateParts(new Date(), env.timezone);
    const driveService = new GoogleDriveService({
      ...env.googleDrive,
      excelFilename: env.excelFilename
    });
    const excelService = new ExcelService({ sheetName: env.excelSheetName });

    const structureBefore = await driveService.ensureYearStructure(year);
    const excelBeforeMeta = await driveService.findExcelFile(structureBefore.yearFolderId);
    assert.ok(excelBeforeMeta, "Quejas_ciudadano.xlsx debe existir en Google Drive.");
    const { buffer: bufferBefore } = await driveService.downloadExcelFile(excelBeforeMeta.fileId);
    const { existingIds: idsBefore } = await excelService.loadWorkbookAndIds(bufferBefore);
    const nextPreview = await (await fetch(`${baseUrl}/api/v1/solicitudes/next-id`)).json();

    // 1. Prueba 1: Registrar solicitud SIN evidencia + probar reintento idempotente
    const idemKey1 = uuidv4();
    const r1 = await fetch(`${baseUrl}/api/v1/solicitudes`, {
      method: "POST",
      headers: { ...corsHeaders, "Idempotency-Key": idemKey1 },
      body: buildMultipartBody(
        buildSyntheticPayload({
          nombres: "Prueba Uno",
          apellidos: "Sin Evidencia",
          descripcion: "Prueba integral 1: solicitud ciudadana sintetica sin archivo de evidencia adjunto."
        })
      )
    });
    assert.equal(r1.status, 201);
    const r1Text = await r1.text();
    assert.equal(r1Text.includes("refresh_token"), false);
    assert.equal(r1Text.includes("access_token"), false);
    const r1Json = JSON.parse(r1Text);
    assert.equal(r1Json.success, true);
    assert.equal(r1Json.data.id, nextPreview.data.nextId);

    // Reintento con la misma Idempotency-Key
    const r1Retry = await fetch(`${baseUrl}/api/v1/solicitudes`, {
      method: "POST",
      headers: { ...corsHeaders, "Idempotency-Key": idemKey1 },
      body: buildMultipartBody(
        buildSyntheticPayload({
          nombres: "Prueba Uno",
          apellidos: "Sin Evidencia",
          descripcion: "Prueba integral 1: solicitud ciudadana sintetica sin archivo de evidencia adjunto."
        })
      )
    });
    assert.equal(r1Retry.status, 200);
    const r1RetryJson = await r1Retry.json();
    assert.equal(r1RetryJson.data.id, r1Json.data.id);

    // 2. Prueba 2: Registrar solicitud CON imagen JPG
    const r2 = await fetch(`${baseUrl}/api/v1/solicitudes`, {
      method: "POST",
      headers: { ...corsHeaders, "Idempotency-Key": uuidv4() },
      body: buildMultipartBody(
        buildSyntheticPayload({
          nombres: "Prueba Dos",
          apellidos: "Con Imagen JPG",
          area: "2-AVALUOS Y CATASTROS",
          motivo: "Atención en ventanillas",
          descripcion: "Prueba integral 2: solicitud ciudadana sintetica con evidencia fotografica JPG."
        }),
        { fileName: "evidencia_prueba.jpg", mimeType: "image/jpeg", buffer: VALID_JPEG_BUFFER }
      )
    });
    assert.equal(r2.status, 201);
    const r2Json = await r2.json();

    // 3. Prueba 3: Registrar solicitud CON archivo PDF
    const r3 = await fetch(`${baseUrl}/api/v1/solicitudes`, {
      method: "POST",
      headers: { ...corsHeaders, "Idempotency-Key": uuidv4() },
      body: buildMultipartBody(
        buildSyntheticPayload({
          nombres: "Prueba Tres",
          apellidos: "Con Documento PDF",
          area: "6-GESTION AMBIENTAL",
          motivo: "Talleres de Educación Ambiental",
          descripcion: "Prueba integral 3: solicitud ciudadana sintetica con respaldo documental en formato PDF."
        }),
        { fileName: "respaldo_prueba.pdf", mimeType: "application/pdf", buffer: VALID_PDF_BUFFER }
      )
    });
    assert.equal(r3.status, 201);
    const r3Json = await r3.json();

    // 4. Prueba 4: Solicitudes simultáneas (una con PNG y una sin evidencia)
    const [r4, r5] = await Promise.all([
      fetch(`${baseUrl}/api/v1/solicitudes`, {
        method: "POST",
        headers: { ...corsHeaders, "Idempotency-Key": uuidv4() },
        body: buildMultipartBody(
          buildSyntheticPayload({
            nombres: "Prueba Cuatro",
            apellidos: "Concurrente PNG",
            area: "16-TRANSITO",
            motivo: "Certificado Único Vehicular",
            descripcion: "Prueba integral 4A: envio simultaneo con imagen PNG para validar cola FIFO y secuencia."
          }),
          { fileName: "captura_prueba.png", mimeType: "image/png", buffer: VALID_PNG_BUFFER }
        )
      }),
      fetch(`${baseUrl}/api/v1/solicitudes`, {
        method: "POST",
        headers: { ...corsHeaders, "Idempotency-Key": uuidv4() },
        body: buildMultipartBody(
          buildSyntheticPayload({
            nombres: "Prueba Cinco",
            apellidos: "Concurrente Texto",
            area: "13-RENTAS",
            motivo: "PATENTES MUNICIPALES",
            descripcion: "Prueba integral 4B: envio simultaneo sin evidencia para validar ausencia de colision de ID."
          })
        )
      })
    ]);
    assert.equal(r4.status, 201);
    assert.equal(r5.status, 201);
    const r4Json = await r4.json();
    const r5Json = await r5.json();

    // 5. Prueba 5: Rechazo de archivo malicioso disfrazado de JPG (sin subir nada a Drive)
    const badFileResp = await fetch(`${baseUrl}/api/v1/solicitudes`, {
      method: "POST",
      headers: { ...corsHeaders, "Idempotency-Key": uuidv4() },
      body: buildMultipartBody(
        buildSyntheticPayload({
          nombres: "Prueba Rechazo",
          apellidos: "Archivo Invalido",
          descripcion: "Prueba negativa: debe rechazar ejecutable renombrado a JPG antes de tocar Google Drive."
        }),
        { fileName: "malicioso.jpg", mimeType: "image/jpeg", buffer: FAKE_EXE_AS_JPG }
      )
    });
    assert.equal(badFileResp.status, 400);
    const badFileJson = await badFileResp.json();
    assert.equal(badFileJson.code, "FILE_CONTENT_MISMATCH");

    // 6. Verificación directa en Google Drive: descargar Excel y listar carpeta Evidencias
    const { buffer: bufferAfter } = await driveService.downloadExcelFile(excelBeforeMeta.fileId);
    const { worksheet, existingIds: idsAfter } = await excelService.loadWorkbookAndIds(bufferAfter);
    const evidenceFiles = await listFolderFiles(driveService, structureBefore.evidencesFolderId);

    const createdIds = [
      r1Json.data.id,
      r2Json.data.id,
      r3Json.data.id,
      r4Json.data.id,
      r5Json.data.id
    ];

    // Confirmar exactamente 5 filas nuevas, sin duplicados y secuencia consecutiva
    assert.equal(idsAfter.length, idsBefore.length + 5);
    assert.equal(new Set(idsAfter).size, idsAfter.length);

    const rowsById = new Map();
    for (let rowNum = 2; rowNum <= worksheet.rowCount; rowNum += 1) {
      const row = worksheet.getRow(rowNum);
      const id = String(row.getCell(1).value || "").trim();
      if (!id) continue;
      rowsById.set(id, {
        id,
        fecha: String(row.getCell(2).value || ""),
        hora: String(row.getCell(3).value || ""),
        nombres: String(row.getCell(4).value || ""),
        apellidos: String(row.getCell(5).value || ""),
        evidencia: String(row.getCell(15).value || ""),
        estado: String(row.getCell(16).value || "")
      });
    }

    assert.equal(rowsById.get(r1Json.data.id).evidencia, "Sin evidencia");
    assert.ok(rowsById.get(r2Json.data.id).evidencia.startsWith("https://drive.google.com/file/d/"));
    assert.ok(rowsById.get(r3Json.data.id).evidencia.startsWith("https://drive.google.com/file/d/"));
    assert.ok(rowsById.get(r4Json.data.id).evidencia.startsWith("https://drive.google.com/file/d/"));
    assert.equal(rowsById.get(r5Json.data.id).evidencia, "Sin evidencia");

    for (const row of rowsById.values()) {
      assert.equal(row.evidencia.includes("base64"), false);
      assert.equal(row.evidencia.includes("data:image"), false);
      assert.equal(row.estado, "recibida");
    }

    const expectedEvidenceNames = [
      `${r2Json.data.id}.jpg`,
      `${r3Json.data.id}.pdf`,
      `${r4Json.data.id}.png`
    ];
    const driveFileNames = evidenceFiles.map((f) => f.name);
    for (const expectedName of expectedEvidenceNames) {
      assert.ok(
        driveFileNames.includes(expectedName),
        `Falta la evidencia ${expectedName} en Google Drive.`
      );
    }

    return {
      storageMode: healthJson.data.storageMode,
      excelFileId: excelBeforeMeta.fileId,
      evidencesFolderId: structureBefore.evidencesFolderId,
      previousRowsCount: idsBefore.length,
      currentRowsCount: idsAfter.length,
      createdRecords: createdIds.map((id) => rowsById.get(id)),
      idempotentRetryMatchedId: r1RetryJson.data.id,
      rejectedInvalidFileCode: badFileJson.code,
      evidencesInDrive: evidenceFiles.map((f) => ({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        webViewLink: f.webViewLink
      }))
    };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const isDirectExecution =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isDirectExecution) {
  runPhase3Integration()
    .then((summary) => {
      console.log(JSON.stringify({ success: true, data: summary }, null, 2));
    })
    .catch((err) => {
      console.error(
        JSON.stringify(
          {
            success: false,
            code: err?.code || "PHASE3_INTEGRATION_ERROR",
            message: err?.message || "Error en prueba integral."
          },
          null,
          2
        )
      );
      process.exitCode = 1;
    });
}
