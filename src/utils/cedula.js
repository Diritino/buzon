/**
 * Valida una cédula ecuatoriana de persona natural (10 dígitos, algoritmo módulo 10).
 * @param {string} cedula
 * @returns {{ valida: boolean, mensaje: string }}
 */
export function validarCedulaEcuatoriana(cedula) {
  if (!cedula || typeof cedula !== "string") {
    return { valida: false, mensaje: "Ingresa tu número de cédula." };
  }
  const limpio = cedula.trim();
  if (!/^\d{10}$/.test(limpio)) {
    return { valida: false, mensaje: "La cédula debe contener exactamente 10 dígitos numéricos." };
  }
  const provincia = Number.parseInt(limpio.substring(0, 2), 10);
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) {
    return { valida: false, mensaje: "Código de provincia no válido en la cédula." };
  }
  const tercerDigito = Number.parseInt(limpio.charAt(2), 10);
  if (tercerDigito >= 6) {
    return { valida: false, mensaje: "El tercer dígito de la cédula no corresponde a persona natural." };
  }

  const coeficientes = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let suma = 0;
  for (let i = 0; i < 9; i += 1) {
    let valor = Number.parseInt(limpio.charAt(i), 10) * coeficientes[i];
    if (valor >= 10) {
      valor -= 9;
    }
    suma += valor;
  }
  const residuo = suma % 10;
  const digitoCalculado = residuo === 0 ? 0 : 10 - residuo;
  const decimoDigito = Number.parseInt(limpio.charAt(9), 10);

  if (digitoCalculado !== decimoDigito) {
    return { valida: false, mensaje: "El número de cédula ingresado es incorrecto." };
  }
  return { valida: true, mensaje: "" };
}
