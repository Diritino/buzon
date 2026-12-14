import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { ExcelService, EXCEL_COLUMNS } from "../src/services/excel.service.js";

test("ExcelService crea hoja SolicitudesPendientes con 16 columnas y conserva registros previos", async () => {
  const excelService = new ExcelService({ sheetName: "SolicitudesPendientes" });
  const initialBuffer = await excelService.createInitialWorkbookBuffer();

  const baseRecord = {
    fecha: "2026-12-03",
    hora: "12:30:00",
    nombres: "Ana María",
    apellidos: "Lozano Vera",
    cedula: "1710034065",
    correo: "ana@ejemplo.com",
    telefono: "0991234567",
    ciudad: "San Miguel de los Bancos",
    edad: 28,
    sexo: "Femenino",
    area: "1-AGUA POTABLE Y ALCANTARILLADO",
    motivo: "Cambio de medidor",
    descripcion: "Descripción detallada de prueba número uno para verificar filas.",
    evidencia: "Sin evidencia",
    estado: "recibida"
  };

  const first = await excelService.appendSolicitudRow(initialBuffer, {
    ...baseRecord,
    id: "QUE-2026-00001"
  });
  const second = await excelService.appendSolicitudRow(first.updatedBuffer, {
    ...baseRecord,
    id: "QUE-2026-00002",
    nombres: "Carlos Alberto",
    evidencia: "local-drive://BuzonCiudadano/2026/Evidencias/QUE-2026-00002.jpg"
  });

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(second.updatedBuffer);
  const ws = wb.getWorksheet("SolicitudesPendientes");
  assert.ok(ws);

  const headers = EXCEL_COLUMNS.map((_, idx) => ws.getRow(1).getCell(idx + 1).value);
  assert.deepEqual(
    headers,
    [
      "ID", "Fecha", "Hora", "Nombres", "Apellidos", "Cedula", "Correo",
      "Telefono", "Ciudad", "Edad", "Sexo", "Area", "Motivo", "Descripcion",
      "Evidencia", "Estado"
    ]
  );

  assert.equal(ws.getRow(2).getCell(1).value, "QUE-2026-00001");
  assert.equal(ws.getRow(2).getCell(4).value, "Ana María");
  assert.equal(ws.getRow(3).getCell(1).value, "QUE-2026-00002");
  assert.equal(ws.getRow(3).getCell(4).value, "Carlos Alberto");
  assert.equal(ws.getRow(3).getCell(16).value, "recibida");
});

test("ExcelService rechaza agregar un identificador ya existente en el archivo", async () => {
  const excelService = new ExcelService({ sheetName: "SolicitudesPendientes" });
  const initialBuffer = await excelService.createInitialWorkbookBuffer();

  const row = {
    id: "QUE-2026-00001",
    fecha: "2026-12-03",
    hora: "12:30:00",
    nombres: "Ana",
    apellidos: "Vera",
    cedula: "1710034065",
    correo: "ana@ejemplo.com",
    telefono: "0991234567",
    ciudad: "San Miguel de los Bancos",
    edad: 28,
    sexo: "Femenino",
    area: "1-AGUA POTABLE Y ALCANTARILLADO",
    motivo: "Cambio de medidor",
    descripcion: "Descripción suficientemente larga para cumplir el mínimo requerido.",
    evidencia: "Sin evidencia",
    estado: "recibida"
  };

  const first = await excelService.appendSolicitudRow(initialBuffer, row);
  await assert.rejects(
    () => excelService.appendSolicitudRow(first.updatedBuffer, row),
    (err) => err.code === "DUPLICATE_EXCEL_ID"
  );
});
