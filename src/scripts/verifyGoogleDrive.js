import { env } from "../config/env.js";
import { ExcelService, EXCEL_COLUMNS } from "../services/excel.service.js";
import { GoogleDriveService } from "../services/googleDrive.service.js";
import { getEcuadorDateParts } from "../utils/dateTime.js";

/**
 * Verifica la conexión real con Google Drive API v3 usando OAuth 2.0,
 * comprueba/crea la estructura BuzonCiudadano/<year>/Evidencias sin duplicados
 * y prepara/verifica el archivo anual Quejas_ciudadano.xlsx.
 */
export async function runGoogleDriveVerification({
  config = env,
  year = getEcuadorDateParts(new Date(), config.timezone).year
} = {}) {
  const driveService = new GoogleDriveService({
    ...config.googleDrive,
    authType: "oauth2",
    excelFilename: config.excelFilename
  });
  const excelService = new ExcelService({ sheetName: config.excelSheetName });

  // 1. Verificar autenticación y conectividad real con Google Drive API v3
  const connection = await driveService.verifyConnection();

  // 2. Comprobar si existe la carpeta raíz antes de asegurar la estructura
  const rootName = config.googleDrive.rootFolderName || "BuzonCiudadano";
  const existingRootBefore = config.googleDrive.rootFolderId
    ? { id: config.googleDrive.rootFolderId, name: rootName }
    : await driveService.findFolder(rootName, null);

  // 3. Crear carpetas faltantes y comprobar idempotencia (sin duplicados)
  const firstPass = await driveService.ensureYearStructure(year);
  const secondPass = await driveService.ensureYearStructure(year);

  const noDuplicateFolders =
    firstPass.rootFolderId === secondPass.rootFolderId &&
    firstPass.yearFolderId === secondPass.yearFolderId &&
    firstPass.evidencesFolderId === secondPass.evidencesFolderId;

  if (!noDuplicateFolders) {
    throw new Error("Se detectaron IDs distintos al verificar idempotencia de carpetas en Google Drive.");
  }

  // 4. Preparar creación, lectura y actualización segura de Quejas_ciudadano.xlsx
  let excelMeta = await driveService.findExcelFile(secondPass.yearFolderId);
  let excelCreated = false;

  if (!excelMeta) {
    const initialBuffer = await excelService.createInitialWorkbookBuffer();
    excelMeta = await driveService.createExcelFile(secondPass.yearFolderId, initialBuffer);
    excelCreated = true;
  }

  const downloaded = await driveService.downloadExcelFile(excelMeta.fileId);
  const { worksheet, existingIds } = await excelService.loadWorkbookAndIds(downloaded.buffer);
  const updated = await driveService.updateExcelFile(
    excelMeta.fileId,
    downloaded.buffer,
    downloaded.version
  );

  return {
    connection,
    year,
    rootFolderExistedBefore: Boolean(existingRootBefore),
    folders: {
      rootFolderName: rootName,
      rootFolderId: secondPass.rootFolderId,
      yearFolderId: secondPass.yearFolderId,
      evidencesFolderId: secondPass.evidencesFolderId,
      noDuplicateFolders
    },
    excel: {
      fileName: config.excelFilename,
      fileId: updated.fileId,
      createdDuringCheck: excelCreated,
      sheetName: worksheet.name,
      columnCount: EXCEL_COLUMNS.length,
      existingRecordsCount: existingIds.length,
      versionChecked: Boolean(downloaded.version)
    }
  };
}

const isDirectExecution =
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isDirectExecution) {
  runGoogleDriveVerification()
    .then((summary) => {
      console.log(JSON.stringify({ success: true, data: summary }, null, 2));
    })
    .catch((err) => {
      console.error(
        JSON.stringify(
          {
            success: false,
            code: err?.code || "GOOGLE_DRIVE_VERIFY_ERROR",
            message: err?.message || "Error al verificar Google Drive."
          },
          null,
          2
        )
      );
      process.exitCode = 1;
    });
}
