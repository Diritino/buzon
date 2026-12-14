import test from "node:test";
import assert from "node:assert/strict";
import { IdentifierService } from "../src/services/identifier.service.js";

test("IdentifierService calcula consecutivos sin depender del conteo de filas y reinicia por año", () => {
  const service = new IdentifierService({ prefix: "QUE" });

  // Sin registros previos en 2026
  assert.equal(service.computeNextId([], 2026), "QUE-2026-00001");

  // Con saltos (00001 y 00004): debe asignar 00005, no 00003
  assert.equal(
    service.computeNextId(["QUE-2026-00001", "QUE-2026-00004"], 2026),
    "QUE-2026-00005"
  );

  // Cambio de año: debe reiniciar en 00001 aunque existan registros de 2026
  assert.equal(
    service.computeNextId(["QUE-2026-00001", "QUE-2026-00099"], 2027),
    "QUE-2027-00001"
  );
});

test("IdentifierService detecta si un identificador ya existe en el Excel", () => {
  const service = new IdentifierService({ prefix: "QUE" });
  assert.throws(
    () => service.assertIdDoesNotExist(["QUE-2026-00001"], "que-2026-00001"),
    (err) => err.code === "DUPLICATE_IDENTIFIER_CONFLICT"
  );
});
