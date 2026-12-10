import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { C13_PickerModal, type PickerOption } from '../components/C13_PickerModal';
import { C14_SummaryCard } from '../components/C14_SummaryCard';
import { C15_InfoBanner } from '../components/C15_InfoBanner';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { formatPKR, formatPartyBalance, getTodayISODate, toIntegerPKR } from '../lib/formatters';
import { entryDateInputProps, isBackdated } from '../lib/entryDates';
import { dailyRateRepo, productRepo, purchaseRepo, supplierRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import {
  EGG_PRODUCT_ID,
  formatPerEggRate,
  getLastUsedUnit,
  getUnitPackSize,
  normalizeEggUnit,
  setLastUsedUnit,
  type EggBillUnit,
} from '../lib/eggUnits';
import { SuccessModal } from './SuccessModal';

interface PurchaseLineDraft {
  productId: string;
  unit: EggBillUnit;
  quantity: string;
  rate: string;
  rateTouched?: boolean;
}

export function S14_NewPurchaseScreen() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);

  const { data: suppliers } = useAsyncData(() => supplierRepo.getAllWithBalances(), []);
  const { data: products } = useAsyncData(() => productRepo.getAllWithStock(), []);

  const [supplierId, setSupplierId] = useState('');
  const prefillProductId = !isEdit ? (searchParams.get('productId') || EGG_PRODUCT_ID) : EGG_PRODUCT_ID;
  const prefillUnit: EggBillUnit = (!isEdit && normalizeEggUnit(searchParams.get('unit'))) || getLastUsedUnit();
  const prefillQty = !isEdit && searchParams.get('qty') ? String(Math.max(1, Math.round(Number(searchParams.get('qty')) || 1))) : '1';
  const [lines, setLines] = useState<PurchaseLineDraft[]>([
    { productId: prefillProductId, unit: prefillUnit, quantity: prefillQty, rate: '0' },
  ]);
  const [paidAmount, setPaidAmount] = useState('0');
  const [billDate, setBillDate] = useState(getTodayISODate());
  const [manualNumber, setManualNumber] = useState('');
  // Rate in effect for the selected bill date (latest daily rate on or before it)
  const { data: dailyRates } = useAsyncData(() => dailyRateRepo.getRatesForDate(billDate), [billDate]);
  const findPurchaseRate = (productId: string, unit: 'crate' | 'tray'): number | null => {
    const found = dailyRates?.find((r) => r.product_id === productId && r.unit === unit && r.kind === 'purchase');
    return found ? found.rate : null;
  };
  const ratePrefillDateRef = useRef('');
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [successBillNo, setSuccessBillNo] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editBlocked, setEditBlocked] = useState(false);
  useUnsavedChanges(
    !showSuccess &&
      (lines.some((l) => Number(l.rate) > 0 || Number(l.quantity) > 1) || Number(paidAmount) > 0)
  );
  const [pickerState, setPickerState] = useState<
    { type: 'supplier' } | { type: 'product'; lineIndex: number } | null
  >(null);

  useEffect(() => {
    if (isEdit && id) {
      void purchaseRepo.getByIdWithItems(id).then((detail) => {
        if (!detail) return;
        setSupplierId(detail.purchase.supplier_id);
        setBillDate(detail.purchase.bill_date);
        if (detail.purchase.initial_paid === undefined || detail.purchase.initial_paid === null) {
          setEditBlocked(true);
          setErrorMsg('Cannot edit this purchase bill because initial_paid is missing. Please run the data migration first.');
        } else {
          setEditBlocked(false);
          setPaidAmount(String(detail.purchase.initial_paid));
        }
        setManualNumber(detail.purchase.bill_no);
        if (detail.items.length > 0) {
          setLines(
            detail.items.map((item) => ({
              productId: item.product_id,
              unit: normalizeEggUnit(item.unit) ?? 'crate',
              quantity: String(item.quantity),
              rate: String(item.rate),
              rateTouched: true,
            }))
          );
        }
      });
    }
  }, [id, isEdit]);

  useEffect(() => {
    if (!isEdit && suppliers?.length && !supplierId) setSupplierId(suppliers[0].id);
  }, [suppliers, supplierId, isEdit]);

  useEffect(() => {
    if (!isEdit && products?.length) {
      setLines((prev) =>
        prev.map((line, idx) => {
          if (idx !== 0 || line.productId) return line;
          const found = products.find((p) => p.id === line.productId) ?? products[0];
          return found ? { ...line, productId: found.id } : line;
        })
      );
    }
  }, [products, isEdit]);

  // Prefill line rates from the selected date's rate. Runs once per date so a
  // background data refresh (or a hand-edited rate) is never clobbered.
  useEffect(() => {
    if (isEdit || !dailyRates?.length) return;
    if (ratePrefillDateRef.current === billDate) return;
    ratePrefillDateRef.current = billDate;
    setLines((prev) =>
      prev.map((line) => {
        if (line.rateTouched || line.unit === 'pc') return line;
        const r = findPurchaseRate(line.productId, line.unit);
        return r !== null ? { ...line, rate: r > 0 ? String(r) : '' } : line;
      })
    );
  }, [dailyRates, billDate, isEdit]);

  const selectedSupplier = suppliers?.find((s) => s.id === supplierId);

  const computedLines = lines.map((line) => {
    const qtyNum = Math.max(0, toIntegerPKR(line.quantity));
    const rateNum = Math.max(0, toIntegerPKR(line.rate));
    return {
      ...line,
      qtyNum,
      rateNum,
      lineTotal: qtyNum * rateNum,
      product: products?.find((p) => p.id === line.productId),
    };
  });

  const totalAmount = computedLines.reduce((sum, l) => sum + l.lineTotal, 0);
  const paidNum = Math.max(0, toIntegerPKR(paidAmount));
  const paidError = paidNum > totalAmount
    ? `Paid amount cannot exceed bill total (PKR ${totalAmount.toLocaleString('en-PK')})`
    : null;
  const balanceAmount = totalAmount - Math.min(paidNum, totalAmount);

  const supplierOptions: PickerOption[] = (suppliers ?? []).map((s) => ({
    value: s.id,
    label: s.name,
    subtitle: `${s.phone} • ${formatPartyBalance(s.balance_payable)}`,
  }));
  const productOptions: PickerOption[] = (products ?? []).map((p) => ({
    value: p.id,
    label: p.name,
    subtitle: `Stock: ${p.stock_qty} ${p.unit}`,
  }));

  const updateLine = (index: number, patch: Partial<PurchaseLineDraft>) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const handleAddLine = () => {
    const defaultProd = products?.[0];
    setLines((prev) => [
      ...prev,
      {
        productId: defaultProd?.id ?? EGG_PRODUCT_ID,
        unit: getLastUsedUnit(),
        quantity: '1',
        rate: defaultProd ? String(defaultProd.default_purchase_rate) : '0',
      },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  // Single fresh line used by "Save and add another"
  const createDefaultLine = (): PurchaseLineDraft => {
    const prod = products?.find((p) => p.id === prefillProductId) ?? products?.[0];
    const rateUnit = prefillUnit === 'pc' ? 'tray' : prefillUnit;
    const foundRate = findPurchaseRate(prod?.id ?? prefillProductId, rateUnit);
    return {
      productId: prod?.id ?? prefillProductId,
      unit: rateUnit,
      quantity: '1',
      rate: foundRate !== null
        ? String(foundRate || '')
        : prod
          ? String(prod.default_purchase_rate)
          : '0',
    };
  };

  const performSave = async (andAnother: boolean) => {
    if (editBlocked) return;
    if (!supplierId) { setErrorMsg('Please select a supplier.'); return; }
    if (computedLines.length === 0 || computedLines.some((l) => !l.productId)) {
      setErrorMsg('Please select an egg product for every row.');
      return;
    }
    if (computedLines.some((l) => l.qtyNum < 1)) {
      setErrorMsg('Quantity must be at least 1 for every item.');
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        supplier_id: supplierId,
        bill_date: billDate,
        paid_amount: paidNum,
        manual_number: manualNumber.trim() || undefined,
        items: computedLines.map((l) => ({
          product_id: l.productId,
          quantity: l.qtyNum,
          rate: l.rateNum,
          unit: l.unit,
        })),
      };
      if (isEdit && id) {
        await purchaseRepo.updatePurchase(id, payload, user);
        showToast('Purchase bill updated.');
        navigate(`/purchases/${id}`, { replace: true });
      } else {
        const created = await purchaseRepo.createPurchase(payload, user);
        if (andAnother) {
          // Stay on the screen: reset entry fields, keep bill date + supplier
          showToast(`Purchase ${created.bill_no} saved. Ready for the next purchase.`);
          setLines([createDefaultLine()]);
          setPaidAmount('0');
          setManualNumber('');
        } else {
          setSuccessBillNo(created.bill_no);
          setShowSuccess(true);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save purchase.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => performSave(false);
  const handleSaveAndAnother = () => performSave(true);

  const handleDelete = async () => {
    if (!isEdit || !id) return;
    if (!confirm('Void this purchase bill? It will be excluded from totals, stock and reports, and cannot be restored.')) return;
    setSaving(true);
    try {
      await purchaseRepo.softDelete(id, user);
      showToast('Purchase bill voided.');
      navigate('/purchases', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to void purchase.');
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header
        title={isEdit ? 'Edit Purchase' : 'New Purchase'}
        backTo={isEdit && id ? `/purchases/${id}` : '/purchases'}
      />
      <div className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField label="Supplier" value={selectedSupplier?.name ?? 'Select supplier...'} onTapSelect={() => setPickerState({ type: 'supplier' })} />

        {computedLines.map((line, index) => (
          <div key={index} className="flex flex-col gap-3 bg-surface/60 rounded-2xl p-3 border border-border-subtle">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-deep">
                Item {computedLines.length > 1 ? `#${index + 1}` : ''}
              </span>
              {computedLines.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveLine(index)}
                  className="text-[12px] font-semibold text-danger"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="space-y-1.5">
              <span className="block text-[12px] font-medium text-muted">Egg type</span>
              <div className="grid grid-cols-2 gap-2">
                {(products ?? []).filter((p) => p.is_active !== false).map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => {
                      const unitForRate = line.unit === 'pc' ? 'tray' : line.unit;
                      const nextRate = !line.rateTouched ? findPurchaseRate(prod.id, unitForRate) : null;
                      updateLine(index, {
                        productId: prod.id,
                        ...(nextRate !== null
                          ? { rate: nextRate > 0 ? String(nextRate) : '' }
                          : !line.rateTouched
                            ? { rate: String(prod.default_purchase_rate) }
                            : {}),
                      });
                    }}
                    className={`min-h-[44px] rounded-xl text-[13px] font-semibold border transition-colors ${
                      line.productId === prod.id
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-ink border-border-subtle'
                    }`}
                  >
                    {prod.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[12px] font-medium text-muted">Unit (Egg)</span>
              <div className="grid grid-cols-2 gap-2">
                {(['crate', 'tray'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => {
                      setLastUsedUnit(u);
                      const nextRate = !line.rateTouched ? findPurchaseRate(line.productId, u) : null;
                      updateLine(index, {
                        unit: u,
                        ...(nextRate !== null ? { rate: nextRate > 0 ? String(nextRate) : '' } : {}),
                      });
                    }}
                    className={`min-h-[44px] rounded-xl text-[13px] font-semibold border transition-colors ${
                      line.unit === u
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-ink border-border-subtle'
                    }`}
                  >
                    {u === 'crate' ? `Crate (${getUnitPackSize('crate')})` : `Tray (${getUnitPackSize('tray')})`}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <C10_FormField label="Quantity" type="number" min={1} value={line.quantity} onChange={(e) => updateLine(index, { quantity: e.target.value })} />
              <div>
                <C10_FormField label="Rate (PKR)" type="number" min={0} value={line.rate} onChange={(e) => updateLine(index, { rate: e.target.value, rateTouched: true })} />
                {toIntegerPKR(line.rate) > 0 ? (
                  <p className="text-[10px] text-muted mt-0.5">about PKR {formatPerEggRate(toIntegerPKR(line.rate), getUnitPackSize(line.unit))} per egg</p>
                ) : (
                  <p className="text-[10px] text-warning mt-0.5">Set today's rate</p>
                )}
              </div>
            </div>
            <div className="bg-surface rounded-xl px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[13px] text-muted">Line total</span>
              <span className="text-[16px] font-bold text-primary">{formatPKR(line.lineTotal)}</span>
            </div>
          </div>
        ))}

        <C11_Button type="button" size="md" variant="soft" onClick={handleAddLine}>
          + Add another item
        </C11_Button>

        {isBackdated(billDate) && (
          <C15_InfoBanner variant="warning" message={`Backdated entry: ${billDate}`} />
        )}
        <div className="grid grid-cols-2 gap-3">
          <C10_FormField label="Paid amount (PKR)" type="number" min={0} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
          <C10_FormField label="Bill date" type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} {...entryDateInputProps()} />
        </div>
        <div className="flex flex-col gap-1.5">
          <C10_FormField
            label="Invoice no. (leave empty for automatic)"
            value={manualNumber}
            onChange={(e) => setManualNumber(e.target.value)}
            placeholder="INV-0042"
          />
          <p className="text-[11px] text-muted px-1">Leave empty to auto-generate. Must be unique.</p>
        </div>
        <div className="flex flex-col gap-2.5 mt-1">
          <C06_SectionHeader title="Bill summary" />
          <C14_SummaryCard rows={[
            { label: 'Total amount', value: formatPKR(totalAmount), tone: 'primary' },
            { label: 'Paid amount', value: formatPKR(paidNum), tone: 'primary' },
            { label: 'Balance / credit', value: formatPKR(balanceAmount), tone: balanceAmount > 0 ? 'warning' : 'primary' },
          ]} />
        </div>
        <C15_InfoBanner message="Stock will increase only after this purchase is saved." />
        {paidError && (
          <p className="text-[12px] text-danger font-medium -mt-1">{paidError}</p>
        )}
        {errorMsg && <p className="text-[12px] text-danger font-medium">{errorMsg}</p>}
        {isEdit ? (
          <div className="mt-auto grid grid-cols-5 gap-3 pt-2">
            <C11_Button type="button" variant="danger" fullWidth className="col-span-2 !text-[13px]" disabled={saving} onClick={handleDelete}>
              Void record
            </C11_Button>
            <C11_Button type="button" fullWidth className="col-span-3" onClick={handleSave} disabled={saving || Boolean(paidError) || editBlocked}>
              {saving ? 'Saving...' : 'Update Purchase'}
            </C11_Button>
          </div>
        ) : (
          <div className="mt-auto pt-2 flex flex-col gap-3">
            <C11_Button onClick={handleSave} disabled={saving || Boolean(paidError)}>
              {saving ? 'Saving...' : 'Save Purchase'}
            </C11_Button>
            {!isEdit && (
              <C11_Button type="button" variant="soft" onClick={handleSaveAndAnother} disabled={saving || Boolean(paidError)}>
                {saving ? 'Saving...' : 'Save and add another'}
              </C11_Button>
            )}
          </div>
        )}
      </div>
      <C13_PickerModal open={pickerState?.type === 'supplier'} title="Select Supplier" options={supplierOptions} selectedValue={supplierId} onSelect={(opt) => setSupplierId(opt.value)} onClose={() => setPickerState(null)} />
      <C13_PickerModal
        open={pickerState?.type === 'product'}
        title="Select Egg Product"
        options={productOptions}
        selectedValue={pickerState?.type === 'product' ? lines[pickerState.lineIndex]?.productId : undefined}
        onSelect={(opt) => {
          if (pickerState?.type !== 'product') return;
          const p = products?.find((x) => x.id === opt.value);
          updateLine(pickerState.lineIndex, {
            productId: opt.value,
            rate: p ? String(p.default_purchase_rate) : '0',
          });
        }}
        onClose={() => setPickerState(null)}
      />
      <SuccessModal
        open={showSuccess}
        title="Purchase saved"
        body={`Purchase ${successBillNo} was recorded and stock was updated automatically.`}
        buttonLabel="Back to purchases"
        onAction={() => navigate('/purchases', { replace: true })}
      />
    </C01_MobileShell>
  );
}
