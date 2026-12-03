import { getCachedSetting, setCachedSetting } from './appSettingsCache';

export const DEFAULT_EGGS_PER_TRAY = 30;
export const DEFAULT_TRAYS_PER_CRATE = 12;
export const EGG_PRODUCT_ID = 'prod_egg';

const LAST_USED_UNIT_KEY = 'egg_khata_last_unit';

let memoryEggsPerTray = DEFAULT_EGGS_PER_TRAY;
let memoryTraysPerCrate = DEFAULT_TRAYS_PER_CRATE;
let memoryLastUsedUnit: EggBillUnit = 'crate';
let memoryLowStockPieces = 300;

export function getLowStockThresholdPieces(): number {
  const val = getCachedSetting<number>('low_stock_threshold_pieces', memoryLowStockPieces);
  return Number.isFinite(val) && val >= 0 ? val : memoryLowStockPieces;
}

export function setLowStockThresholdPieces(pieces: number): void {
  const clean = Math.max(0, Math.round(pieces));
  memoryLowStockPieces = clean;
  setCachedSetting('low_stock_threshold_pieces', clean);
}

export type EggBillUnit = 'crate' | 'tray' | 'pc';

export interface UnitDef {
  key: EggBillUnit;
  label: string;
  singular: string;
  plural: string;
  getPackSize: (eggsPerTray?: number, traysPerCrate?: number) => number;
}

export function getEggsPerTray(): number {
  const val = getCachedSetting<number>('eggs_per_tray', memoryEggsPerTray);
  return Number.isFinite(val) && val > 0 ? val : DEFAULT_EGGS_PER_TRAY;
}

export function setEggsPerTray(value: number): void {
  const clean = Math.max(1, Math.round(value));
  memoryEggsPerTray = clean;
  setCachedSetting('eggs_per_tray', clean);
}

export function getTraysPerCrate(): number {
  const val = getCachedSetting<number>('trays_per_crate', memoryTraysPerCrate);
  return Number.isFinite(val) && val > 0 ? val : DEFAULT_TRAYS_PER_CRATE;
}

export function setTraysPerCrate(value: number): void {
  const clean = Math.max(1, Math.round(value));
  memoryTraysPerCrate = clean;
  setCachedSetting('trays_per_crate', clean);
}

export const UNIT_REGISTRY: Record<EggBillUnit, UnitDef> = {
  crate: {
    key: 'crate',
    label: 'Crate',
    singular: 'crate',
    plural: 'crates',
    getPackSize: (ept = getEggsPerTray(), tpc = getTraysPerCrate()) =>
      Math.max(1, Math.round(ept)) * Math.max(1, Math.round(tpc)),
  },
  tray: {
    key: 'tray',
    label: 'Tray',
    singular: 'tray',
    plural: 'trays',
    getPackSize: (ept = getEggsPerTray()) => Math.max(1, Math.round(ept)),
  },
  pc: {
    key: 'pc',
    label: 'Pc',
    singular: 'egg',
    plural: 'eggs',
    getPackSize: () => 1,
  },
};

export const EGG_BILL_UNITS: readonly EggBillUnit[] = Object.keys(UNIT_REGISTRY) as EggBillUnit[];

export function isValidEggUnit(raw?: string | null): raw is EggBillUnit {
  return raw === 'crate' || raw === 'tray' || raw === 'pc';
}

export function normalizeEggUnit(raw?: string | null): EggBillUnit | null {
  if (raw === 'crate' || raw === 'tray' || raw === 'pc') return raw;
  if (raw === 'piece' || raw === 'pcs') return 'pc';
  return null;
}

export function getLastUsedUnit(): EggBillUnit {
  if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
    return memoryLastUsedUnit;
  }
  const raw = localStorage.getItem(LAST_USED_UNIT_KEY);
  return isValidEggUnit(raw) ? raw : memoryLastUsedUnit;
}

export function setLastUsedUnit(unit: EggBillUnit): void {
  memoryLastUsedUnit = unit;
  if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
    localStorage.setItem(LAST_USED_UNIT_KEY, unit);
  }
}

export function getUnitPackSize(
  unit: EggBillUnit | string,
  eggsPerTray: number = getEggsPerTray(),
  traysPerCrate: number = getTraysPerCrate()
): number {
  const norm = normalizeEggUnit(unit);
  if (!norm) return 1;
  return UNIT_REGISTRY[norm].getPackSize(eggsPerTray, traysPerCrate);
}

/**
 * Normalize unit, compute pack_size from UNIT_REGISTRY, and reject unknown units
 * or conflicting client-supplied pack_size values.
 */
export function formatQty(quantity: number, unit: string): string {
  const norm = normalizeEggUnit(unit) ?? unit;
  const abs = Math.abs(quantity);
  if (norm === 'crate') return `${quantity} ${abs === 1 ? 'crate' : 'crates'}`;
  if (norm === 'tray') return `${quantity} ${abs === 1 ? 'tray' : 'trays'}`;
  if (norm === 'pc') return `${quantity} ${abs === 1 ? 'pc' : 'pcs'}`;
  return `${quantity} ${norm}`;
}

export function formatLineSummary(
  lines: Array<{ product_name?: string; quantity: number; unit: string }>
): string {
  return lines
    .map((l) =>
      l.product_name ? `${l.product_name} - ${formatQty(l.quantity, l.unit)}` : formatQty(l.quantity, l.unit)
    )
    .join(', ');
}

export function resolveLineUnitAndPackSize(
  rawUnit: string | null | undefined,
  clientPackSize?: number
): { unit: EggBillUnit; packSize: number } {
  const unit = normalizeEggUnit(rawUnit);
  if (!unit) {
    throw new Error('Valid unit (crate, tray, or pc) is required.');
  }
  const packSize = getUnitPackSize(unit);
  if (clientPackSize !== undefined && clientPackSize !== packSize) {
    throw new Error(
      `Conflicting pack_size ${clientPackSize} for unit ${unit}; expected ${packSize}.`
    );
  }
  return { unit, packSize };
}

/**
 * Convert a bill line quantity + unit to integer base pieces.
 * Uses explicit packSize when provided, otherwise resolves from UNIT_REGISTRY.
 */
export function toBasePieces(
  quantity: number,
  unit: EggBillUnit | string,
  packSize?: number
): number {
  const qty = Math.round(quantity);
  const norm = normalizeEggUnit(unit);
  if (!norm || norm === 'pc') return qty;
  const resolvedPack =
    packSize !== undefined && Number.isFinite(packSize) && packSize >= 1
      ? Math.round(packSize)
      : UNIT_REGISTRY[norm].getPackSize();
  return qty * resolvedPack;
}

/**
 * Format integer pieces as "X crates + Y trays + Z eggs", omitting zero parts.
 */
export function formatStock(
  pieces: number,
  eggsPerTray: number = getEggsPerTray(),
  traysPerCrate: number = getTraysPerCrate()
): string {
  const total = Math.round(pieces);
  if (total === 0) return '0 eggs';

  const sign = total < 0 ? '-' : '';
  let rem = Math.abs(total);

  const perTray = Math.max(1, Math.round(eggsPerTray));
  const perCrate = perTray * Math.max(1, Math.round(traysPerCrate));

  const crates = Math.floor(rem / perCrate);
  rem = rem % perCrate;
  const trays = Math.floor(rem / perTray);
  const eggs = rem % perTray;

  const parts: string[] = [];
  if (crates > 0) parts.push(crates === 1 ? '1 crate' : `${crates} crates`);
  if (trays > 0) parts.push(trays === 1 ? '1 tray' : `${trays} trays`);
  if (eggs > 0) parts.push(eggs === 1 ? '1 egg' : `${eggs} eggs`);

  return `${sign}${parts.join(' + ')}`;
}

export function formatUnitDescription(
  unit: EggBillUnit | string,
  packSize?: number,
  productName?: string
): string {
  const norm = normalizeEggUnit(unit);
  if (norm === 'crate') {
    const size = packSize && packSize > 1 ? Math.round(packSize) : UNIT_REGISTRY.crate.getPackSize();
    return productName ? `${productName} - Crate of ${size}` : `Egg (Crate of ${size})`;
  }
  if (norm === 'tray') {
    const size = packSize && packSize > 1 ? Math.round(packSize) : UNIT_REGISTRY.tray.getPackSize();
    return productName ? `${productName} - Tray of ${size}` : `Egg (Tray of ${size})`;
  }
  return productName ? `${productName} - Piece` : 'Egg (Piece)';
}

export function formatPerEggRate(unitRate: number, packSize: number): string {
  if (!Number.isFinite(unitRate) || unitRate <= 0) return '0.0';
  const size = Math.max(1, Math.round(packSize));
  return (unitRate / size).toFixed(1);
}

export function getRateForUnit(
  rate: {
    sale_rate_crate?: number;
    sale_rate_tray: number;
    sale_rate_piece: number;
    purchase_rate_crate?: number;
    purchase_rate_tray: number;
    purchase_rate_piece: number;
  } | null | undefined,
  unit: EggBillUnit,
  side: 'sale' | 'purchase'
): number {
  if (!rate) return 0;
  if (side === 'sale') {
    if (unit === 'crate') return rate.sale_rate_crate ?? 0;
    if (unit === 'tray') return rate.sale_rate_tray ?? 0;
    return rate.sale_rate_piece ?? 0;
  }
  if (unit === 'crate') return rate.purchase_rate_crate ?? 0;
  if (unit === 'tray') return rate.purchase_rate_tray ?? 0;
  return rate.purchase_rate_piece ?? 0;
}
