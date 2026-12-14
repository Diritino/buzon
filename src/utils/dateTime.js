/**
 * Obtiene fecha, hora y año en la zona horaria institucional (por defecto America/Guayaquil).
 * @param {Date} date
 * @param {string} timeZone
 * @returns {{ year: number, fecha: string, hora: string }}
 */
export function getEcuadorDateParts(date = new Date(), timeZone = "America/Guayaquil") {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });

  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, part.value])
  );

  const year = Number.parseInt(parts.year, 10);
  const hour = parts.hour === "24" ? "00" : parts.hour;

  return {
    year,
    fecha: `${parts.year}-${parts.month}-${parts.day}`,
    hora: `${hour}:${parts.minute}:${parts.second}`
  };
}
