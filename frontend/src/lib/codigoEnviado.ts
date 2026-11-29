/**
 * Recuerda (en esta pestaña) que ya se envió un código a un correo y hasta cuándo vale. Así, si la persona vuelve
 * atrás o recarga, puede escribir el código que ya tiene en lugar de pedir otro (y chocar con el límite de envíos).
 */
const clave = (proposito: string, email: string) => `feriabot.codigo.${proposito}.${email.trim().toLowerCase()}`;

export function recordarCodigo(proposito: string, email: string, minutos: number): void {
  try {
    sessionStorage.setItem(clave(proposito, email), String(Date.now() + minutos * 60_000));
  } catch {
    /* sin almacenamiento: solo se pierde el atajo */
  }
}

export function codigoVigente(proposito: string, email: string): boolean {
  try {
    return Number(sessionStorage.getItem(clave(proposito, email)) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

export function olvidarCodigo(proposito: string, email: string): void {
  try {
    sessionStorage.removeItem(clave(proposito, email));
  } catch {
    /* sin almacenamiento */
  }
}
