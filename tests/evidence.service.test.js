import test from "node:test";
import assert from "node:assert/strict";
import { EvidenceService } from "../src/services/evidence.service.js";
import {
  FAKE_EXE_BUFFER,
  VALID_JPEG_BUFFER,
  VALID_PDF_BUFFER,
  VALID_PNG_BUFFER
} from "./helpers/testApp.js";

test("EvidenceService valida firmas binarias reales de JPG, PNG y PDF", () => {
  const service = new EvidenceService({ maxFileSizeMb: 5, maxFilesPerSubmission: 5 });

  const validated = service.validateFiles([
    { originalname: "foto.jpg", mimetype: "image/jpeg", size: VALID_JPEG_BUFFER.length, buffer: VALID_JPEG_BUFFER },
    { originalname: "captura.png", mimetype: "image/png", size: VALID_PNG_BUFFER.length, buffer: VALID_PNG_BUFFER },
    { originalname: "oficio.pdf", mimetype: "application/pdf", size: VALID_PDF_BUFFER.length, buffer: VALID_PDF_BUFFER }
  ]);

  assert.equal(validated.length, 3);
  assert.equal(service.buildEvidenceFileName("QUE-2026-00001", 0, 1, ".jpg"), "QUE-2026-00001.jpg");
  assert.equal(service.buildEvidenceFileName("QUE-2026-00001", 1, 3, ".pdf"), "QUE-2026-00001_2.pdf");
});

test("EvidenceService rechaza ejecutables renombrados o contenido que no coincide con la extensión", () => {
  const service = new EvidenceService({ maxFileSizeMb: 5, maxFilesPerSubmission: 5 });

  assert.throws(
    () =>
      service.validateFiles([
        { originalname: "virus.exe.jpg", mimetype: "image/jpeg", size: VALID_JPEG_BUFFER.length, buffer: VALID_JPEG_BUFFER }
      ]),
    (err) => err.code === "DANGEROUS_FILE_TYPE"
  );

  assert.throws(
    () =>
      service.validateFiles([
        { originalname: "falso.jpg", mimetype: "image/jpeg", size: FAKE_EXE_BUFFER.length, buffer: FAKE_EXE_BUFFER }
      ]),
    (err) => err.code === "FILE_CONTENT_MISMATCH"
  );

  assert.throws(
    () =>
      service.validateFiles([
        { originalname: "disfraz.png", mimetype: "image/png", size: VALID_PDF_BUFFER.length, buffer: VALID_PDF_BUFFER }
      ]),
    (err) => err.code === "FILE_CONTENT_MISMATCH"
  );
});
