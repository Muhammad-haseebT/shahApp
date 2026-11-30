export const DEFAULT_EGGS_PER_TRAY = 30;
export const EGG_PRODUCT_ID = 'prod_egg';
const EGGS_PER_TRAY_KEY = 'egg_khata_eggs_per_tray';
let memoryEggsPerTray = DEFAULT_EGGS_PER_TRAY;

export function getEggsPerTray(): number {
  if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
    return memoryEggsPerTray;
  }
  const raw = localStorage.getItem(EGGS_PER_TRAY_KEY);
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_EGGS_PER_TRAY;
}

export function setEggsPerTray(value: number): void {
  const clean = Math.max(1, Math.round(value));
  memoryEggsPerTray = clean;
  if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
    localStorage.setItem(EGGS_PER_TRAY_KEY, String(clean));
  }
}

export type EggBillUnit = 'tray' | 'piece';

/**
 * Convert a bill line quantity + unit to integer base pieces.
 * No float math: uses Math.round on inputs.
 */
export function toBasePieces(
  quantity: number,
  unit: EggBillUnit | string,
  packSize: number = DEFAULT_EGGS_PER_TRAY
): number {
  const qty = Math.round(quantity);
  if (unit === 'tray') {
    const size = Math.max(1, Math.round(packSize));
    return qty * size;
  }
  return qty;
}

/**
 * Format integer pieces as "X trays + Y eggs".
 * Edge cases:
 * - 0 -> "0 eggs"
 * - 29 -> "29 eggs"
 * - 30 -> "1 tray"
 * - 61 -> "2 trays + 1 egg"
 */
export function formatStock(
  pieces: number,
  eggsPerTray: number = DEFAULT_EGGS_PER_TRAY
): string {
  const total = Math.round(pieces);
  if (total === 0) return '0 eggs';

  const sign = total < 0 ? '-' : '';
  const abs = Math.abs(total);
  const perTray = Math.max(1, Math.round(eggsPerTray));

  const trays = Math.floor(abs / perTray);
  const rem = abs % perTray;

  const trayLabel = trays === 1 ? '1 tray' : `${trays} trays`;
  const eggLabel = rem === 1 ? '1 egg' : `${rem} eggs`;

  if (trays > 0 && rem > 0) {
    return `${sign}${trayLabel} + ${eggLabel}`;
  }
  if (trays > 0) {
    return `${sign}${trayLabel}`;
  }
  return `${sign}${eggLabel}`;
}
