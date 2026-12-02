import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { C13_PickerModal, type PickerOption } from '../components/C13_PickerModal';
import { C15_InfoBanner } from '../components/C15_InfoBanner';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { EGG_PRODUCT_ID, formatStock, getEggsPerTray, toBasePieces } from '../lib/eggUnits';
import { EGG_UNITS } from '../lib/constants';
import { entryDateInputProps, isBackdated } from '../lib/entryDates';
import { getTodayISODate, toIntegerPKR } from '../lib/formatters';
import { productRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

type EntryType = 'purchase' | 'opening' | 'correction' | 'damage';
const ENTRY_TYPE_OPTIONS: PickerOption[] = [
  { value: 'purchase', label: 'Purchase', subtitle: 'Opens New Purchase (supplier, rate & payment)' },
  { value: 'opening', label: 'Opening stock', subtitle: 'Initial stock on hand (no money effect)' },
  { value: 'correction', label: 'Correction (+/-)', subtitle: 'Signed adjustment (no money effect)' },
  { value: 'damage', label: 'Damage or broken', subtitle: 'Decrease stock for loss (no money effect)' },
];
const UNIT_OPTIONS: PickerOption[] = EGG_UNITS.map((u) => ({ value: u, label: u }));

export function S18_AddItemStockEntryScreen() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);

  const { data: products } = useAsyncData(() => productRepo.getAllWithStock(), []);
  const eggsPerTray = getEggsPerTray();

  const prefilledProductId = searchParams.get('productId') ?? '';
  const [selectedExistingId, setSelectedExistingId] = useState(prefilledProductId);
  const [itemName, setItemName] = useState('');
  const [unit, setUnit] = useState<string>('tray');
  const [quantity, setQuantity] = useState('');
  const [entryDate, setEntryDate] = useState(getTodayISODate());
  const [entryType, setEntryType] = useState<EntryType>('opening');
  const [note, setNote] = useState('');
  const [defaultSaleRate, setDefaultSaleRate] = useState('');
  const [defaultPurchaseRate, setDefaultPurchaseRate] = useState('');
  const [reorderLevel, setReorderLevel] = useState('25');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  useUnsavedChanges(Boolean(quantity.trim()) || Boolean(note.trim()));
  const [pickerType, setPickerType] = useState<'unit' | 'entry_type' | 'product' | null>(null);

  const selectExistingProduct = (productId: string) => {
    const p = products?.find((x) => x.id === productId);
    if (!p) return;
    setSelectedExistingId(p.id);
    setItemName(p.name);
    setUnit(p.unit);
    setDefaultSaleRate(String(p.default_sale_rate));
    setDefaultPurchaseRate(String(p.default_purchase_rate));
    setReorderLevel(String(p.reorder_level));
  };

  // Prefill if adding stock to an existing product
  useEffect(() => {
    if (prefilledProductId && products) {
      selectExistingProduct(prefilledProductId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefilledProductId, products]);

  const productOptions: PickerOption[] = (products ?? []).map((p) => ({
    value: p.id,
    label: p.name,
    subtitle: `Current: ${p.stock_qty} ${p.unit}`,
  }));

  // Stock as of the chosen entry date — re-runs when the product or date changes
  const stockProductId = selectedExistingId || prefilledProductId;
  const { data: stockAsOf } = useAsyncData(
    () => (stockProductId ? productRepo.getStockAsOf(stockProductId, entryDate) : Promise.resolve(null)),
    [stockProductId, entryDate]
  );
  const currentStock = products?.find((p) => p.id === stockProductId)?.stock_qty ?? 0;

  // Would this entry take stock (as of entryDate) below zero?
  const qtyNum = Number(quantity);
  const deltaPieces =
    entryType === 'opening' || entryType === 'correction'
      ? toBasePieces(qtyNum, unit, eggsPerTray)
      : entryType === 'damage'
        ? -toBasePieces(qtyNum, unit, eggsPerTray)
        : 0;
  const wouldGoNegative =
    isBackdated(entryDate) &&
    stockAsOf != null &&
    !Number.isNaN(qtyNum) &&
    qtyNum !== 0 &&
    entryType !== 'purchase' &&
    stockAsOf + deltaPieces < 0;

  const performSave = async (andAnother: boolean) => {
    if (entryType === 'purchase') {
      const params = new URLSearchParams();
      params.set('productId', selectedExistingId || EGG_PRODUCT_ID);
      if (quantity && Number(quantity) > 0) params.set('qty', quantity);
      params.set('unit', unit === 'tray' ? 'tray' : 'piece');
      navigate(`/purchases/new?${params.toString()}`);
      return;
    }

    const qtyNum = Number(quantity);
    if (!itemName.trim()) { setErrorMsg('Item name is required.'); return; }
    if (!unit) { setErrorMsg('Unit is required.'); return; }
    if (!quantity || isNaN(qtyNum) || qtyNum === 0) { setErrorMsg('Enter a valid non-zero quantity.'); return; }
    if (entryType !== 'correction' && qtyNum < 0) {
      setErrorMsg('Use "Correction (+/-)" for negative quantities.');
      return;
    }
    const repoEntryType = entryType === 'damage' ? 'stock_out' : entryType === 'opening' ? 'stock_in' : 'correction';
    const defaultNote = entryType === 'damage' ? 'Damage or broken' : entryType === 'opening' ? 'Opening stock' : '';
    setErrorMsg(null);
    setSaving(true);
    try {
      await productRepo.createItemOrStockEntry({
        name: itemName.trim(),
        unit: unit as Parameters<typeof productRepo.createItemOrStockEntry>[0]['unit'],
        quantity: qtyNum,
        entry_type: repoEntryType,
        note: note.trim() || defaultNote,
        default_sale_rate: toIntegerPKR(defaultSaleRate),
        default_purchase_rate: toIntegerPKR(defaultPurchaseRate),
        reorder_level: toIntegerPKR(reorderLevel),
        movement_date: entryDate,
      }, user);
      if (andAnother) {
        // Stay on the screen: reset quantity/note, keep date, product and entry type
        showToast('Item / stock entry saved. Ready for the next entry.');
        setErrorMsg(null);
        setQuantity('');
        setNote('');
      } else {
        showToast('Item / stock entry saved.');
        navigate(prefilledProductId ? `/stock/${prefilledProductId}` : '/stock', { replace: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => performSave(false);
  const handleSaveAndAnother = () => performSave(true);

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header
        title="Add Item / Stock Entry"
        backTo={prefilledProductId ? `/stock/${prefilledProductId}` : '/stock'}
      />
      <div className="flex-1 px-4 pb-8 flex flex-col gap-4">
        {products && products.length > 0 && !prefilledProductId && (
          <C10_FormField
            label="Existing item (optional — tap to pick)"
            value={
              selectedExistingId
                ? products.find((p) => p.id === selectedExistingId)?.name ?? 'Pick existing item...'
                : 'New item (or tap to pick existing)'
            }
            onTapSelect={() => setPickerType('product')}
          />
        )}
        {prefilledProductId && (
          <div className="bg-soft rounded-xl px-4 py-2 text-[12px] text-primary font-medium">
            Adding stock to existing product — name and unit pre-filled.
          </div>
        )}
        <C10_FormField
          label="Item name"
          value={itemName}
          onChange={(e) => {
            setItemName(e.target.value);
            if (selectedExistingId) setSelectedExistingId('');
          }}
          placeholder="e.g. Farm White Eggs (Tray - 30)"
        />
        <C10_FormField label="Unit" value={unit} onTapSelect={() => setPickerType('unit')} />
        <C10_FormField
          label="Date"
          type="date"
          value={entryDate}
          onChange={(e) => setEntryDate(e.target.value)}
          {...entryDateInputProps()}
        />
        {isBackdated(entryDate) && (
          <C15_InfoBanner variant="warning" message={`Backdated entry: ${entryDate}`} />
        )}
        {stockProductId && stockAsOf != null && (
          isBackdated(entryDate) ? (
            <C15_InfoBanner
              variant="warning"
              message={`Stock on ${entryDate}: ${formatStock(stockAsOf)} • Current stock: ${formatStock(currentStock)}`}
            />
          ) : (
            <C15_InfoBanner message={`Current stock: ${formatStock(currentStock)}`} />
          )
        )}
        {wouldGoNegative && (
          <C15_InfoBanner
            variant="warning"
            message={`Stock on ${entryDate} would go negative. Add an Opening stock entry dated at the start of your history first.`}
          />
        )}
        <C10_FormField label="Quantity" type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="e.g. 50" />
        <C10_FormField label="Entry type" value={ENTRY_TYPE_OPTIONS.find((o) => o.value === entryType)?.label ?? entryType} onTapSelect={() => setPickerType('entry_type')} />
        <p className="text-[12px] text-muted -mt-2 px-1">
          {entryType === 'purchase'
            ? 'Purchase records supplier, rate, and payment through New Purchase.'
            : `Changes stock only — there is no money effect (does not affect Purchases or Expenses).${
                entryType === 'opening'
                  ? " Opening stock = stock at the START of your history, not today's stock."
                  : ''
              }`}
        </p>
        <C10_FormField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Opening stock" />
        <div className="grid grid-cols-3 gap-2">
          <C10_FormField label="Sale rate" type="number" value={defaultSaleRate} onChange={(e) => setDefaultSaleRate(e.target.value)} placeholder="850" />
          <C10_FormField label="Purchase rate" type="number" value={defaultPurchaseRate} onChange={(e) => setDefaultPurchaseRate(e.target.value)} placeholder="780" />
          <C10_FormField label="Reorder at" type="number" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} placeholder="25" />
        </div>
        {errorMsg && <p className="text-[12px] text-danger font-medium">{errorMsg}</p>}
        <div className="mt-auto pt-2 flex flex-col gap-3">
          <C11_Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : entryType === 'purchase' ? 'Continue to Purchase' : 'Save stock'}
          </C11_Button>
          {!prefilledProductId && (
            <C11_Button
              type="button"
              variant="soft"
              onClick={handleSaveAndAnother}
              disabled={saving || entryType === 'purchase'}
            >
              {saving ? 'Saving...' : 'Save and add another'}
            </C11_Button>
          )}
        </div>
      </div>
      <C13_PickerModal open={pickerType === 'product'} title="Select Existing Item" options={productOptions} selectedValue={selectedExistingId} onSelect={(o) => selectExistingProduct(o.value)} onClose={() => setPickerType(null)} />
      <C13_PickerModal open={pickerType === 'unit'} title="Select Unit" options={UNIT_OPTIONS} selectedValue={unit} onSelect={(o) => setUnit(o.value)} onClose={() => setPickerType(null)} />
      <C13_PickerModal open={pickerType === 'entry_type'} title="Select Entry Type" options={ENTRY_TYPE_OPTIONS} selectedValue={entryType} onSelect={(o) => setEntryType(o.value as EntryType)} onClose={() => setPickerType(null)} />
    </C01_MobileShell>
  );
}
