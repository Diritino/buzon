import { z } from "zod";
import { validate as isValidUuid } from "uuid";
import { AREAS_MOTIVOS, FORM_LIMITS } from "../config/catalog.js";
import { validarCedulaEcuatoriana } from "../utils/cedula.js";
import { AppError } from "../utils/AppError.js";

const NAME_REGEX = /^[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s'-]+$/;
const PHONE_REGEX = /^(09\d{8}|0[2-7]\d{7})$/;

function parseConsentimiento(value) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "on", "si", "sí"].includes(normalized)) return true;
    if (["false", "0", "off", "no"].includes(normalized)) return false;
  }
  return value;
}

export function createSolicitudSchema(defaultCity = "San Miguel de los Bancos") {
  return z
    .object({
      nombres: z
        .string({ required_error: "Ingresa tus nombres." })
        .trim()
        .min(2, "El texto de nombres es demasiado corto.")
        .max(FORM_LIMITS.MAX_NAME_LENGTH, `Los nombres no pueden superar ${FORM_LIMITS.MAX_NAME_LENGTH} caracteres.`)
        .regex(NAME_REGEX, "Los nombres solo deben contener letras."),
      apellidos: z
        .string({ required_error: "Ingresa tus apellidos." })
        .trim()
        .min(2, "El texto de apellidos es demasiado corto.")
        .max(FORM_LIMITS.MAX_NAME_LENGTH, `Los apellidos no pueden superar ${FORM_LIMITS.MAX_NAME_LENGTH} caracteres.`)
        .regex(NAME_REGEX, "Los apellidos solo deben contener letras."),
      cedula: z
        .string({ required_error: "Ingresa tu número de cédula." })
        .trim()
        .superRefine((val, ctx) => {
          const check = validarCedulaEcuatoriana(val);
          if (!check.valida) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: check.mensaje
            });
          }
        }),
      correo: z
        .string({ required_error: "Ingresa un correo electrónico." })
        .trim()
        .toLowerCase()
        .max(FORM_LIMITS.MAX_EMAIL_LENGTH, `El correo no puede superar ${FORM_LIMITS.MAX_EMAIL_LENGTH} caracteres.`)
        .email("Ingresa un correo electrónico válido."),
      telefono: z
        .string({ required_error: "Ingresa tu número de teléfono de contacto." })
        .transform((val) => val.replace(/[\s-]/g, ""))
        .refine((val) => /^\d+$/.test(val), "El teléfono solo debe contener números.")
        .refine(
          (val) => PHONE_REGEX.test(val),
          "Ingresa un teléfono válido de Ecuador (ej. 09XXXXXXXX para celular o 02XXXXXXX para fijo)."
        ),
      ciudad: z
        .string()
        .trim()
        .max(FORM_LIMITS.MAX_CITY_LENGTH, `La ciudad no puede superar ${FORM_LIMITS.MAX_CITY_LENGTH} caracteres.`)
        .optional()
        .transform((val) => (val && val.length > 0 ? val : defaultCity)),
      edad: z.coerce
        .number({ invalid_type_error: "Ingresa una edad válida en números." })
        .int("La edad debe ser un número entero.")
        .min(FORM_LIMITS.EDAD_MIN, `La edad debe estar comprendida entre ${FORM_LIMITS.EDAD_MIN} y ${FORM_LIMITS.EDAD_MAX} años.`)
        .max(FORM_LIMITS.EDAD_MAX, `La edad debe estar comprendida entre ${FORM_LIMITS.EDAD_MIN} y ${FORM_LIMITS.EDAD_MAX} años.`),
      sexo: z.enum(FORM_LIMITS.SEXO_PERMITIDOS, {
        errorMap: () => ({ message: "Selecciona una opción de sexo válida." })
      }),
      area: z
        .string({ required_error: "Selecciona un área municipal." })
        .trim()
        .refine((val) => Object.prototype.hasOwnProperty.call(AREAS_MOTIVOS, val), {
          message: "Selecciona un área municipal válida."
        }),
      motivo: z.string({ required_error: "Selecciona un motivo." }).trim().min(1, "Selecciona un motivo válido."),
      descripcion: z
        .string({ required_error: "Describe tu queja o sugerencia." })
        .trim()
        .min(
          FORM_LIMITS.MIN_DESCRIPTION_LENGTH,
          `Por favor proporciona una descripción más detallada (mínimo ${FORM_LIMITS.MIN_DESCRIPTION_LENGTH} caracteres).`
        )
        .max(
          FORM_LIMITS.MAX_DESCRIPTION_LENGTH,
          `La descripción no puede superar los ${FORM_LIMITS.MAX_DESCRIPTION_LENGTH} caracteres.`
        ),
      consentimiento: z
        .any()
        .optional()
        .transform(parseConsentimiento)
        .refine((val) => val === undefined || val === true, {
          message: "Debes autorizar el tratamiento de datos para continuar."
        })
    })
    .superRefine((data, ctx) => {
      const motivosArea = AREAS_MOTIVOS[data.area];
      if (!motivosArea || !motivosArea.includes(data.motivo)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["motivo"],
          message: "Selecciona un motivo válido para el área elegida."
        });
      }
    });
}

export function validateSolicitudPayload(rawBody, defaultCity = "San Miguel de los Bancos") {
  const schema = createSolicitudSchema(defaultCity);
  const parsed = schema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => ({
      field: issue.path.join(".") || "solicitud",
      message: issue.message
    }));
    throw new AppError(
      "Los datos de la solicitud no son válidos.",
      400,
      "VALIDATION_ERROR",
      details
    );
  }
  return parsed.data;
}

export function validateIdempotencyKey(rawKey) {
  if (rawKey === undefined || rawKey === null || rawKey === "") {
    return null;
  }
  if (typeof rawKey !== "string" || !isValidUuid(rawKey.trim())) {
    throw new AppError(
      "La clave de idempotencia (Idempotency-Key) debe tener formato UUID válido.",
      400,
      "INVALID_IDEMPOTENCY_KEY"
    );
  }
  return rawKey.trim().toLowerCase();
}
