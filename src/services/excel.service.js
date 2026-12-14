import ExcelJS from "exceljs";
import { AppError } from "../utils/AppError.js";

export const EXCEL_COLUMNS = Object.freeze([
  { header: "ID", key: "id", width: 18 },
  { header: "Fecha", key: "fecha", width: 14 },
  { header: "Hora", key: "hora", width: 12 },
  { header: "Nombres", key: "nombres", width: 22 },
  { header: "Apellidos", key: "apellidos", width: 22 },
  { header: "Cedula", key: "cedula", width: 15 },
  { header: "Correo", key: "correo", width: 28 },
  { header: "Telefono", key: "telefono", width: 15 },
  { header: "Ciudad", key: "ciudad", width: 24 },
  { header: "Edad", key: "edad", width: 10 },
  { header: "Sexo", key: "sexo", width: 24 },
  { header: "Area", key: "area", width: 34 },
  { header: "Motivo", key: "motivo", width: 42 },
  { header: "Descripcion", key: "descripcion", width: 50 },
  { header: "Evidencia", key: "evidencia", width: 48 },
  { header: "Estado", key: "estado", width: 14 }
]);

const HEADER_FILL = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF0F2B48" }
};

const HEADER_FONT = {
  name: "Calibri",
  size: 11,
  bold: true,
  color: { argb: "FFFFFFFF" }
};

const HEADER_BORDER = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "medium", color: { argb: "FFD97706" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } }
};

const DATA_BORDER = {
  top: { style: "thin", color: { argb: "FFE2E8F0" } },
  left: { style: "thin", color: { argb: "FFE2E8F0" } },
  bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
  right: { style: "thin", color: { argb: "FFE2E8F0" } }
};

/**
 * Servicio encargado de crear, leer y actualizar el archivo Excel anual
 * usando exclusivamente ExcelJS, conservando todos los registros previos.
 */
export class ExcelService {
  /**
   * @param {{ sheetName?: string }} options
   */
  constructor({ sheetName = "SolicitudesPendientes" } = {}) {
    this.sheetName = sheetName;
  }

  /**
   * Aplica estructura, encabezados, anchos, congelado y autofiltro a la hoja.
   * @param {import('exceljs').Worksheet} worksheet
   */
  configureWorksheetStructure(worksheet) {
    const headerRow = worksheet.getRow(1);
    EXCEL_COLUMNS.forEach((col, index) => {
      const colNumber = index + 1;
      const column = worksheet.getColumn(colNumber);
      column.width = col.width;
      const cell = headerRow.getCell(colNumber);
      if (!cell.value) {
        cell.value = col.header;
      }
      cell.fill = HEADER_FILL;
      cell.font = HEADER_FONT;
      cell.border = HEADER_BORDER;
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    });

    headerRow.height = 26;
    headerRow.commit();

    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    const lastRow = Math.max(1, worksheet.rowCount);
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: lastRow, column: EXCEL_COLUMNS.length }
    };
  }

  /**
   * Crea un libro Excel inicial válido con la hoja SolicitudesPendientes.
   * @returns {Promise<Buffer>}
   */
  async createInitialWorkbookBuffer() {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Buzón Ciudadano GADMSMB";
    workbook.created = new Date();
    workbook.modified = new Date();

    const worksheet = workbook.addWorksheet(this.sheetName);
    EXCEL_COLUMNS.forEach((col, index) => {
      worksheet.getRow(1).getCell(index + 1).value = col.header;
    });
    this.configureWorksheetStructure(worksheet);

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }

  /**
   * Lee un buffer Excel y devuelve el workbook, la hoja y todos los IDs existentes.
   * @param {Buffer} buffer
   * @returns {Promise<{ workbook: import('exceljs').Workbook, worksheet: import('exceljs').Worksheet, existingIds: string[] }>}
   */
  async loadWorkbookAndIds(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new AppError("El archivo Excel recibido está vacío o dañado.", 500, "INVALID_EXCEL_BUFFER");
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer);
    } catch (error) {
      throw new AppError(
        "No fue posible leer la estructura del archivo Excel.",
        500,
        "EXCEL_PARSE_ERROR",
        { reason: error.message }
      );
    }

    let worksheet = workbook.getWorksheet(this.sheetName);
    if (!worksheet) {
      worksheet = workbook.addWorksheet(this.sheetName);
      EXCEL_COLUMNS.forEach((col, index) => {
        worksheet.getRow(1).getCell(index + 1).value = col.header;
      });
      this.configureWorksheetStructure(worksheet);
    }

    const existingIds = [];
    for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      const rawId = row.getCell(1).value;
      if (rawId !== null && rawId !== undefined) {
        const textId = typeof rawId === "object" && rawId.text ? String(rawId.text) : String(rawId);
        const trimmed = textId.trim();
        if (trimmed) {
          existingIds.push(trimmed);
        }
      }
    }

    return { workbook, worksheet, existingIds };
  }

  /**
   * Agrega exclusivamente una nueva fila al final sin alterar filas anteriores.
   * @param {Buffer} currentBuffer
   * @param {object} record
   * @returns {Promise<{ updatedBuffer: Buffer, rowCount: number }>}
   */
  async appendSolicitudRow(currentBuffer, record) {
    const { workbook, worksheet, existingIds } = await this.loadWorkbookAndIds(currentBuffer);

    const candidateId = String(record.id || "").trim().toUpperCase();
    const alreadyExists = existingIds.some((id) => id.toUpperCase() === candidateId);
    if (alreadyExists) {
      throw new AppError(
        `El identificador ${record.id} ya existe en el archivo Excel.`,
        409,
        "DUPLICATE_EXCEL_ID"
      );
    }

    // Buscar la última fila realmente ocupada para evitar sobrescribir o dejar huecos inesperados
    let targetRowNumber = 2;
    for (let r = worksheet.rowCount; r >= 2; r -= 1) {
      const row = worksheet.getRow(r);
      const hasAnyValue = EXCEL_COLUMNS.some((_, idx) => {
        const val = row.getCell(idx + 1).value;
        return val !== null && val !== undefined && String(val).trim() !== "";
      });
      if (hasAnyValue) {
        targetRowNumber = r + 1;
        break;
      }
    }

    const values = [
      record.id,
      record.fecha,
      record.hora,
      record.nombres,
      record.apellidos,
      record.cedula,
      record.correo,
      record.telefono,
      record.ciudad,
      record.edad,
      record.sexo,
      record.area,
      record.motivo,
      record.descripcion,
      record.evidencia,
      record.estado
    ];

    const newRow = worksheet.getRow(targetRowNumber);
    values.forEach((value, index) => {
      const cell = newRow.getCell(index + 1);
      cell.value = value;
      cell.font = { name: "Calibri", size: 11, color: { argb: "FF0F172A" } };
      cell.border = DATA_BORDER;
      const colKey = EXCEL_COLUMNS[index].key;
      const shouldWrap = colKey === "descripcion" || colKey === "evidencia" || colKey === "motivo";
      cell.alignment = {
        vertical: "top",
        horizontal: colKey === "edad" || colKey === "estado" || colKey === "fecha" || colKey === "hora" ? "center" : "left",
        wrapText: shouldWrap
      };
    });
    newRow.commit();

    this.configureWorksheetStructure(worksheet);
    workbook.modified = new Date();

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return {
      updatedBuffer: Buffer.from(arrayBuffer),
      rowCount: targetRowNumber
    };
  }
}
