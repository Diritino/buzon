import test from "node:test";
import assert from "node:assert/strict";
import {
  validateIdempotencyKey,
  validateSolicitudPayload
} from "../src/validators/solicitud.validator.js";
import { buildValidSolicitudPayload } from "./helpers/testApp.js";

test("Validador acepta una solicitud ecuatoriana válida y asigna ciudad por defecto", () => {
  const raw = buildValidSolicitudPayload({ ciudad: undefined });
  const parsed = validateSolicitudPayload(raw, "San Miguel de los Bancos");

  assert.equal(parsed.nombres, "Juan Carlos");
  assert.equal(parsed.cedula, "1710034065");
  assert.equal(parsed.ciudad, "San Miguel de los Bancos");
  assert.equal(parsed.edad, 32);
});

test("Validador rechaza cédula ecuatoriana inválida y motivo incompatible con el área", () => {
  assert.throws(
    () => validateSolicitudPayload(buildValidSolicitudPayload({ cedula: "1710034069" })),
    (err) => err.statusCode === 400 && err.code === "VALIDATION_ERROR"
  );

  assert.throws(
    () =>
      validateSolicitudPayload(
        buildValidSolicitudPayload({
          area: "3-CAMAL",
          motivo: "Cambio de medidor"
        })
      ),
    (err) => err.statusCode === 400 && err.details.some((d) => d.field === "motivo")
  );
});

test("Validador exige UUID válido cuando se envía Idempotency-Key", () => {
  assert.equal(validateIdempotencyKey(undefined), null);
  assert.equal(
    validateIdempotencyKey("550E8400-E29B-41D4-A716-446655440000"),
    "550e8400-e29b-41d4-a716-446655440000"
  );
  assert.throws(
    () => validateIdempotencyKey("clave-no-uuid"),
    (err) => err.statusCode === 400 && err.code === "INVALID_IDEMPOTENCY_KEY"
  );
});
