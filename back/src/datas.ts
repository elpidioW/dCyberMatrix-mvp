const FUSO_BRASILIA_MS = -3 * 3600_000;

export function isoBrasilia(data: Date): string {
  const local = new Date(data.getTime() + FUSO_BRASILIA_MS);
  return `${local.toISOString().slice(0, 19)}-03:00`;
}

export function dataBrasilia(data: Date): string {
  return isoBrasilia(data).slice(0, 10);
}

export function anoEmBrasilia(data: Date): string {
  return isoBrasilia(data).slice(0, 4);
}

export function somarMinutos(data: Date, minutos: number): Date {
  return new Date(data.getTime() + minutos * 60_000);
}

export function diasEntre(inicio: Date, fim: Date): number {
  return Math.floor((fim.getTime() - inicio.getTime()) / 86_400_000);
}
