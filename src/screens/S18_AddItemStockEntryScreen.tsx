import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { C15_InfoBanner } from '../components/C15_InfoBanner';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import {
  EGG_BILL_UNITS,
  EGG_PRODUCT_ID,
  formatStock,
  getLastUsedUnit,
  getUnitPackSize,
  setLastUsedUnit,
  toBasePieces,
  type EggBillUnit,
} from '../lib/eggUnits';
import { entryDateInputProps, isBackdated, validateEntryDate } from '../lib/entryDates';
import { getTodayISODate, toIntegerPKR } from '../lib/formatters';
import { productRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import { SuccessModal } from './SuccessModal';

type EntryType = 'opening' | 'correction' | 'damage';

export function S18_AddItemStockEntryScreen() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);

  const initialType = searchParams.get('type');
  const [entryType, setEntryType] = useState<EntryType>(
    initialType === 'opening' || initialType === 'damage' || initialType === 'correction'
      ? initialType
      : 'correction'
  );
  const [direction, setDirection] = useState<'add' | 'remove'>('add');
  const [unit, setUnit] = useState<EggBillUnit>(() => getLastUsedUnit());
  const [quantity, setQuantity] = useState('1');
  const [entryDate, setEntryDate] = useState(getTodayISODate());
  const [note, setNote] = useState('');
  const [openingConfirmed, setOpeningConfirmed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [availableAsOf, setAvailableAsOf] = useState<number | null>(null);

  useUnsavedChanges(!showSuccess && Boolean(note.trim()));

  const { data: movements } = useAsyncData(
    () => productRepo.getMovementsByProduct(EGG_PRODUCT_ID),
    []
  );

  useEffect(() => {
    let active = true;
    void productRepo.getStockAsOf(EGG_PRODUCT_ID, entryDate).then((qty) => {
      if (active) setAvailableAsOf(qty);
    });
    return () => {
      active = false;
    };
  }, [entryDate]);

  useEffect(() => {
    setOpeningConfirmed(false);
  }, [entryType, entryDate]);

  const isRemoval = entryType === 'damage' || (entryType === 'correction' && direction === 'remove');
  const qtyNum = Math.max(0, toIntegerPKR(quantity));
  const pieces = toBasePieces(qtyNum, unit, getUnitPackSize(unit));
  const signedDelta = isRemoval ? -pieces : pieces;
  const stockAfter = (availableAsOf ?? 0) + signedDelta;

  const hasExistingMovementsOnOrBefore =
    entryType === 'opening' &&
    Boolean(movements?.some((m) => m.movement_date <= entryDate));

  const performSave = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    const dateErr = validateEntryDate(entryDate, 'entry date');
    if (dateErr) nextErrors.entryDate = dateErr;

    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      nextErrors.quantity = 'Enter a whole number greater than 0.';
    }

    if (isRemoval && availableAsOf !== null && pieces > availableAsOf) {
      nextErrors.quantity = `Only ${formatStock(availableAsOf)} available on ${entryDate}.`;
    }

    if (hasExistingMovementsOnOrBefore && !openingConfirmed) {
      nextErrors.opening = 'Please confirm adding Opening stock despite existing entries.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const unitLabel = qtyNum === 1 ? unit : `${unit}s`;
    const typeLabel =
      entryType === 'opening' ? 'Opening' : entryType === 'damage' ? 'Damage' : 'Correction';
    const defaultNote = `${typeLabel}: ${qtyNum} ${unitLabel}`;

    setSaving(true);
    try {
      await productRepo.addStockMovement(
        {
          product_id: EGG_PRODUCT_ID,
          type: entryType === 'opening' ? 'in' : entryType === 'damage' ? 'out' : 'adjust',
          quantity: signedDelta,
          reason: entryType === 'opening' ? 'opening' : entryType === 'damage' ? 'damage' : 'correction',
          party_name: typeLabel,
          movement_date: entryDate,
          note: note.trim() || defaultNote,
        },
        user
      );
      showToast('Stock adjustment saved.');
      setShowSuccess(true);
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to save stock adjustment.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Stock Adjustment" variant="detail" backTo="/stock" />

      <form onSubmit={performSave} className="flex-1 px-4 py-4 pb-24 flex flex-col gap-4">
        <div className="space-y-1.5">
          <span className="block text-[12px] font-medium text-muted">Entry type</span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'opening', label: 'Opening stock' },
                { id: 'correction', label: 'Correction' },
                { id: 'damage', label: 'Damage' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setEntryType(opt.id);
                  setErrors({});
                }}
                className={`min-h-[44px] px-2 rounded-xl text-[12px] font-semibold border transition-colors ${
                  entryType === opt.id
                    ? 'bg-primary text-white border-primary'
                    : 'bg-surface text-ink border-border-subtle'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-muted">
            Stock adjustments update inventory only — no money or party balance effect.
          </p>
        </div>

        {entryType === 'correction' && (
          <div className="space-y-1.5">
            <span className="block text-[12px] font-medium text-muted">Direction</span>
            <div className="grid grid-cols-2 gap-2">
              {(['add', 'remove'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => {
                    setDirection(dir);
                    setErrors({});
                  }}
                  className={`min-h-[44px] rounded-xl text-[13px] font-semibold border transition-colors ${
                    direction === dir
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface text-ink border-border-subtle'
                  }`}
                >
                  {dir === 'add' ? 'Add (+)' : 'Remove (-)'}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <span className="block text-[12px] font-medium text-muted">Unit</span>
          <div className="grid grid-cols-3 gap-2">
            {EGG_BILL_UNITS.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => {
                  setUnit(u);
                  setLastUsedUnit(u);
                  setErrors({});
                }}
                className={`min-h-[44px] rounded-xl text-[13px] font-semibold border transition-colors ${
                  unit === u
                    ? 'bg-primary text-white border-primary'
                    : 'bg-surface text-ink border-border-subtle'
                }`}
              >
                {u === 'crate'
                  ? `Crate (${getUnitPackSize('crate')})`
                  : u === 'tray'
                    ? `Tray (${getUnitPackSize('tray')})`
                    : 'Pc (1)'}
              </button>
            ))}
          </div>
        </div>

        <C10_FormField
          label="Quantity"
          type="number"
          min={1}
          step={1}
          value={quantity}
          onChange={(e) => {
            setQuantity(e.target.value);
            setErrors((p) => ({ ...p, quantity: '' }));
          }}
          error={errors.quantity}
        />

        <div className="bg-surface rounded-2xl p-3.5 border border-border-subtle flex flex-col gap-1">
          <p className="text-[13px] font-semibold text-ink">
            = {pieces.toLocaleString()} {pieces === 1 ? 'egg' : 'eggs'}
          </p>
          <p className="text-[12px] text-muted">
            Stock after this entry:{' '}
            <span className={`font-semibold ${stockAfter < 0 ? 'text-danger' : 'text-primary'}`}>
              {formatStock(stockAfter)}
            </span>
          </p>
        </div>

        <C10_FormField
          label="Entry date"
          type="date"
          value={entryDate}
          onChange={(e) => {
            setEntryDate(e.target.value);
            setErrors((p) => ({ ...p, entryDate: '' }));
          }}
          error={errors.entryDate}
          {...entryDateInputProps()}
        />

        {isBackdated(entryDate) && (
          <C15_InfoBanner
            message={`Backdated entry (${entryDate}): stock availability is checked as of this date.`}
          />
        )}

        {hasExistingMovementsOnOrBefore && (
          <div className="bg-warning-bg border border-warning/30 rounded-2xl p-3.5 flex flex-col gap-2">
            <p className="text-[12px] font-semibold text-warning">
              Opening stock is meant for the start of your history. You already have stock entries; use Correction instead.
            </p>
            <label className="flex items-center gap-2 text-[12px] text-ink font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={openingConfirmed}
                onChange={(e) => {
                  setOpeningConfirmed(e.target.checked);
                  setErrors((p) => ({ ...p, opening: '' }));
                }}
              />
              <span>I understand, continue with Opening stock</span>
            </label>
            {errors.opening && <p className="text-[11px] text-danger">{errors.opening}</p>}
          </div>
        )}

        <C10_FormField
          label="Note (optional)"
          placeholder="e.g. Damage: 3 trays"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />

        {errors.form && (
          <p className="text-[12px] text-danger font-medium">{errors.form}</p>
        )}

        <C11_Button type="submit" size="lg" fullWidth disabled={saving}>
          {saving ? 'Saving...' : 'Save Stock Adjustment'}
        </C11_Button>
      </form>

      <SuccessModal
        open={showSuccess}
        title="Stock Adjusted"
        body="Inventory has been updated."
        buttonLabel="Done"
        onAction={() => navigate('/stock', { replace: true })}
      />
    </C01_MobileShell>
  );
}
