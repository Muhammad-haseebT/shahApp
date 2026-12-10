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
import { addDaysISODate, formatPKR, formatPartyBalance, getTodayISODate, toIntegerPKR } from '../lib/formatters';
import { entryDateInputProps, isBackdated } from '../lib/entryDates';
import { customerRepo, dailyRateRepo, estimateRepo, productRepo, saleRepo } from '../repositories';
import { getInvoiceSettings } from '../lib/invoiceSettings';
import { generateEstimatePdf, shareOrDownloadPdf } from '../lib/pdfGenerator';
import { useUIStore } from '../store/uiStore';
import { SuccessModal } from './SuccessModal';
import {
  EGG_PRODUCT_ID,
  formatPerEggRate,
  formatStock,
  getEggsPerTray,
  getLastUsedUnit,
  getUnitPackSize,
  normalizeEggUnit,
  setLastUsedUnit,
  toBasePieces,
  type EggBillUnit,
} from '../lib/eggUnits';

interface SaleLineDraft {
  productId: string;
  unit: EggBillUnit;
  quantity: string;
  rate: string;
  rateTouched?: boolean;
}

export function S11_NewSaleScreen({ fixedMode = 'sale' }: { fixedMode?: 'sale' | 'estimate' } = {}) {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);

  const { data: customers } = useAsyncData(() => customerRepo.getAllWithBalances(), []);
  const { data: products } = useAsyncData(() => productRepo.getAllWithStock(), []);

  const fromEstimateId = searchParams.get('fromEstimate') ?? searchParams.get('fromEstimateId');
  const isEstimateMode = fixedMode === 'estimate' && !isEdit && !fromEstimateId;

  const [customerId, setCustomerId] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [walkInAddress, setWalkInAddress] = useState('');
  const [estimateDate, setEstimateDate] = useState(getTodayISODate());
  const [validUntil, setValidUntil] = useState(() =>
    addDaysISODate(getTodayISODate(), getInvoiceSettings().estimate_valid_days)
  );
  const [notes, setNotes] = useState('');
  const eggsPerTray = getEggsPerTray();
  const [lines, setLines] = useState<SaleLineDraft[]>([
    { productId: searchParams.get('productId') ?? EGG_PRODUCT_ID, unit: getLastUsedUnit(), quantity: '1', rate: '0' },
  ]);
  const [paidAmount, setPaidAmount] = useState('0');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [dueDate, setDueDate] = useState(addDaysISODate(getTodayISODate(), 7));
  const [billDate, setBillDate] = useState(getTodayISODate());
  const [manualNumber, setManualNumber] = useState('');
  // Rate in effect for the selected bill date (latest daily rate on or before it)
  const { data: dailyRates } = useAsyncData(() => dailyRateRepo.getRatesForDate(billDate), [billDate]);
  const findSaleRate = (productId: string, unit: 'crate' | 'tray'): number | null => {
    const found = dailyRates?.find((r) => r.product_id === productId && r.unit === unit && r.kind === 'sale');
    return found ? found.rate : null;
  };
  const ratePrefillDateRef = useRef('');
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [successBillNo, setSuccessBillNo] = useState('');
  const [createdSaleId, setCreatedSaleId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editBlocked, setEditBlocked] = useState(false);
  useUnsavedChanges(
    !showSuccess &&
      (Boolean(customerId) ||
        Boolean(walkInName.trim()) ||
        Boolean(notes.trim()) ||
        lines.some((l) => Number(l.rate) > 0 || Number(l.quantity) > 1))
  );
  // Own sale's original stock movements in pieces (edit-mode: not double-counted in available)
  const [ownSaleMovementPieces, setOwnSaleMovementPieces] = useState(0);

  const [pickerState, setPickerState] = useState<
    { type: 'customer' } | { type: 'product'; lineIndex: number } | null
  >(null);

  // Prefill edit data or estimate conversion
  useEffect(() => {
    if (isEdit && id) {
      void saleRepo.getByIdWithItems(id).then((detail) => {
        if (!detail) return;
        setCustomerId(detail.sale.customer_id);
        setDueDate(detail.sale.due_date);
        setBillDate(detail.sale.bill_date);
        if (detail.sale.initial_paid === undefined || detail.sale.initial_paid === null) {
          setEditBlocked(true);
          setErrorMsg('Cannot edit this sale bill because initial_paid is missing. Please run the data migration first.');
        } else {
          setEditBlocked(false);
          setPaidAmount(String(detail.sale.initial_paid));
        }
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
      // Fetch this sale's own movements so we don't double-count in available stock
      void saleRepo.getSaleMovementPieces(id).then(setOwnSaleMovementPieces);
    } else if (!isEdit && fromEstimateId) {
      void estimateRepo.getByIdWithItems(fromEstimateId).then((detail) => {
        if (!detail) return;
        if (detail.estimate.customer_id) {
          setCustomerId(detail.estimate.customer_id);
        }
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
  }, [id, isEdit, fromEstimateId]);

  useEffect(() => {
    if (!isEdit && !isEstimateMode && customers && customers.length > 0 && !customerId) {
      setCustomerId(customers[0].id);
    }
  }, [customers, customerId, isEdit, isEstimateMode]);

  useEffect(() => {
    if (!isEdit && products && products.length > 0) {
      setLines((prev) =>
        prev.map((line, idx) => {
          if (idx !== 0) return line;
          const targetId = line.productId || products[0].id;
          const found = products.find((p) => p.id === targetId);
          if (!found) return line;
          if (!line.productId) {
            return { ...line, productId: found.id };
          }
          return line;
        })
      );
    }
  }, [products, isEdit]);

  // Prefill line rates from the selected date's rate. Runs once per date so a
  // background data refresh (or a hand-edited rate) is never clobbered.
  useEffect(() => {
    if (isEdit || fromEstimateId || !dailyRates?.length) return;
    if (ratePrefillDateRef.current === billDate) return;
    ratePrefillDateRef.current = billDate;
    setLines((prev) =>
      prev.map((line) => {
        if (line.rateTouched || line.unit === 'pc') return line;
        const r = findSaleRate(line.productId, line.unit);
        return r !== null ? { ...line, rate: r > 0 ? String(r) : '' } : line;
      })
    );
  }, [dailyRates, billDate, isEdit, fromEstimateId]);

  const selectedCustomer = customers?.find((c) => c.id === customerId);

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

  const subtotalAmount = computedLines.reduce((sum, l) => sum + l.lineTotal, 0);
  const discountNum = Math.max(0, toIntegerPKR(discountAmount));
  const totalAmount = Math.max(0, subtotalAmount - discountNum);
  const paidNum = Math.max(0, toIntegerPKR(paidAmount));
  const paidError = paidNum > totalAmount
    ? `Paid amount cannot exceed bill total (PKR ${totalAmount.toLocaleString('en-PK')})`
    : null;
  const balanceAmount = totalAmount - Math.min(paidNum, totalAmount);

  // Stock banner: selected product's current stock + edit-mode own-movement correction
  const bannerProductId = computedLines[0]?.productId || products?.[0]?.id || EGG_PRODUCT_ID;
  const eggProduct = products?.find((p) => p.id === bannerProductId) ?? products?.[0];
  const currentStockPieces = (eggProduct?.stock_qty ?? 0) + ownSaleMovementPieces;
  // Pieces this form would take out (using registry pack_size, summed per product)
  const requestedPieces = computedLines
    .filter((l) => l.productId === bannerProductId)
    .reduce((sum, l) => sum + toBasePieces(l.qtyNum, l.unit), 0);
  const afterSalePieces = currentStockPieces - requestedPieces;
  const stockBannerMsg = requestedPieces > 0
    ? afterSalePieces < 0
      ? `Available: ${formatStock(currentStockPieces, eggsPerTray)}  •  Not enough stock: short by ${formatStock(Math.abs(afterSalePieces), eggsPerTray)}`
      : `Available: ${formatStock(currentStockPieces, eggsPerTray)}  •  After this sale: ${formatStock(afterSalePieces, eggsPerTray)}`
    : `Available: ${formatStock(currentStockPieces, eggsPerTray)}`;
  const stockWarning = requestedPieces > 0 && afterSalePieces < 0;

  // Lines that would oversell current stock (used for the backdated warning banner and the confirm dialog)
  const oversoldLines = computedLines.filter((l) => l.product && l.qtyNum > l.product.stock_qty);
  const oversoldDetailLines = oversoldLines.map(
    (l) =>
      `${l.product!.name}: entered ${l.qtyNum} ${l.product!.unit}, current stock is ${l.product!.stock_qty} ${l.product!.unit}`
  );

  const customerOptions: PickerOption[] = (customers ?? []).map((c) => ({
    value: c.id,
    label: c.name,
    subtitle: `${c.phone} • ${formatPartyBalance(c.balance_receivable)}`,
  }));

  const productOptions: PickerOption[] = (products ?? []).map((p) => ({
    value: p.id,
    label: p.name,
    subtitle: `Stock: ${p.stock_qty} ${p.unit}`,
  }));

  const updateLine = (index: number, patch: Partial<SaleLineDraft>) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const handleAddLine = () => {
    const defaultProd = products?.[0];
    setLines((prev) => [
      ...prev,
      {
        productId: defaultProd?.id ?? EGG_PRODUCT_ID,
        unit: 'tray' as EggBillUnit,
        quantity: '1',
        rate: defaultProd ? String(defaultProd.default_sale_rate) : '0',
      },
    ]);
  };

  // Single fresh line used by "Save and add another"
  const createDefaultLine = (): SaleLineDraft => {
    const productId = searchParams.get('productId') ?? products?.[0]?.id ?? EGG_PRODUCT_ID;
    const prod = products?.find((p) => p.id === productId) ?? products?.[0];
    const trayRate = findSaleRate(prod?.id ?? productId, 'tray');
    return {
      productId: prod?.id ?? productId,
      unit: 'tray',
      quantity: '1',
      rate: trayRate !== null
        ? String(trayRate)
        : prod
          ? String(prod.default_sale_rate)
          : '0',
    };
  };

  const handleRemoveLine = (index: number) => {
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveEstimate = async (andSharePdf: boolean, andAnother = false) => {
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
      const custName = selectedCustomer?.name ?? (walkInName.trim() || 'Walk-in Customer');
      const custPhone = selectedCustomer?.phone ?? walkInPhone.trim();
      const custAddr = selectedCustomer?.address ?? walkInAddress.trim();
      const created = await estimateRepo.createEstimate(
        {
          customer_id: selectedCustomer ? selectedCustomer.id : null,
          customer_name: custName,
          customer_phone: custPhone,
          customer_address: custAddr,
          estimate_date: estimateDate,
          valid_until: validUntil,
          manual_number: manualNumber.trim() || undefined,
          notes: notes.trim(),
          items: computedLines.map((l) => ({
            product_id: l.productId || EGG_PRODUCT_ID,
            quantity: l.qtyNum,
            rate: l.rateNum,
            unit: l.unit,
          })),
        },
        user
      );

      if (andSharePdf) {
        const detail = await estimateRepo.getByIdWithItems(created.id);
        if (detail) {
          const res = await generateEstimatePdf({
            estimateNo: created.estimate_no,
            estimateDate: created.estimate_date,
            validUntil: created.valid_until,
            customerName: created.customer_name,
            customerPhone: created.customer_phone,
            customerAddress: created.customer_address,
            totalAmount: created.total_amount,
            notes: created.notes,
            items: detail.items,
          });
          await shareOrDownloadPdf(res, true);
        }
      }
      if (andAnother) {
        // Stay on the screen: reset entry fields, keep dates + customer
        showToast(`Estimate ${created.estimate_no} saved. Ready for the next estimate.`);
        setLines([createDefaultLine()]);
        setNotes('');
        setManualNumber('');
        return;
      }
      showToast(`Estimate ${created.estimate_no} saved.`);
      navigate(`/estimates/${created.id}`, { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save estimate.');
    } finally {
      setSaving(false);
    }
  };

  const performSaleSave = async (andAnother: boolean) => {
    if (!customerId) {
      setErrorMsg('Please select a customer.');
      return;
    }
    if (computedLines.length === 0 || computedLines.some((l) => !l.productId)) {
      setErrorMsg('Please select an egg product for every row.');
      return;
    }
    if (computedLines.some((l) => l.qtyNum < 1)) {
      setErrorMsg('Quantity must be at least 1 for every item.');
      return;
    }

    // Backdated bills never prompt — the warning banner already explains the oversell
    if (oversoldLines.length > 0 && !isBackdated(billDate)) {
      const details = oversoldDetailLines.join('\n');
      if (!confirm(`Stock warning:\n${details}\n\nContinue anyway?`)) {
        return;
      }
    }

    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        customer_id: customerId,
        bill_date: billDate,
        due_date: dueDate,
        paid_amount: paidNum,
        discount_amount: discountNum,
        from_estimate_id: fromEstimateId ?? undefined,
        manual_number: manualNumber.trim() || undefined,
        items: computedLines.map((l) => ({
          product_id: l.productId || EGG_PRODUCT_ID,
          quantity: l.qtyNum,
          rate: l.rateNum,
          unit: l.unit,
        })),
      };

      if (isEdit && id) {
        await saleRepo.updateSale(id, payload, user);
        showToast('Sale bill updated.');
        navigate(`/sales/${id}`, { replace: true });
      } else {
        const created = await saleRepo.createSale(payload, user);
        if (andAnother) {
          // Stay on the screen: reset entry fields, keep bill date + customer
          showToast(`Sale ${created.bill_no} saved. Ready for the next sale.`);
          setLines([createDefaultLine()]);
          setPaidAmount('0');
          setManualNumber('');
        } else {
          setSuccessBillNo(created.bill_no);
          setCreatedSaleId(created.id);
          setShowSuccess(true);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save sale.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (editBlocked) return;
    if (isEstimateMode) {
      await handleSaveEstimate(false);
      return;
    }
    await performSaleSave(false);
  };

  const handleSaveAndAnother = () => {
    void performSaleSave(true);
  };

  const handleDelete = async () => {
    if (!isEdit || !id) return;
    if (!confirm('Void this sale bill? It will be excluded from totals, stock and reports, and cannot be restored.')) return;
    setSaving(true);
    try {
      await saleRepo.softDelete(id, user);
      showToast('Sale bill voided.');
      navigate('/sales', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to void sale.');
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header
        title={isEdit ? 'Edit Sale' : isEstimateMode ? 'New Estimate' : 'New Sale'}
        backTo={isEdit && id ? `/sales/${id}` : isEstimateMode ? '/estimates' : '/sales'}
      />

      <div className="flex-1 px-4 pb-8 flex flex-col gap-4">
        {isEstimateMode ? (
          <div className="flex flex-col gap-3">
            <C10_FormField
              label="Customer (optional — tap to pick or leave walk-in)"
              value={selectedCustomer?.name ?? 'Walk-in / Custom customer'}
              onTapSelect={() => setPickerState({ type: 'customer' })}
            />
            {selectedCustomer ? (
              <button
                type="button"
                onClick={() => setCustomerId('')}
                className="text-left text-[12px] font-semibold text-primary -mt-1"
              >
                Clear selected customer (use walk-in text)
              </button>
            ) : (
              <div className="grid grid-cols-1 gap-2.5">
                <C10_FormField
                  label="Walk-in name"
                  value={walkInName}
                  placeholder="Walk-in Customer"
                  onChange={(e) => setWalkInName(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <C10_FormField
                    label="Phone (optional)"
                    value={walkInPhone}
                    placeholder="03xx-xxxxxxx"
                    onChange={(e) => setWalkInPhone(e.target.value)}
                  />
                  <C10_FormField
                    label="Address (optional)"
                    value={walkInAddress}
                    placeholder="City / area"
                    onChange={(e) => setWalkInAddress(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <C10_FormField
            label="Customer"
            value={selectedCustomer?.name ?? 'Select customer...'}
            onTapSelect={() => setPickerState({ type: 'customer' })}
          />
        )}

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
                      const nextRate = !line.rateTouched ? findSaleRate(prod.id, unitForRate) : null;
                      updateLine(index, {
                        productId: prod.id,
                        ...(nextRate !== null
                          ? { rate: nextRate > 0 ? String(nextRate) : '' }
                          : !line.rateTouched
                            ? { rate: String(prod.default_sale_rate) }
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
                      const nextRate = !line.rateTouched ? findSaleRate(line.productId, u) : null;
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
              <C10_FormField
                label="Quantity"
                type="number"
                min={1}
                value={line.quantity}
                onChange={(e) => updateLine(index, { quantity: e.target.value })}
              />
              <div>
                <C10_FormField
                  label="Rate (PKR)"
                  type="number"
                  min={0}
                  value={line.rate}
                  onChange={(e) => updateLine(index, { rate: e.target.value, rateTouched: true })}
                />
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

        {/* Stock banner — live as quantities/units change */}
        <C15_InfoBanner
          message={
            isEstimateMode
              ? `${stockBannerMsg} (Estimate does not deduct stock)`
              : stockBannerMsg
          }
          variant={stockWarning && !isEstimateMode ? 'warning' : 'info'}
        />

        {/* Backdated oversell: warn only, never block saving */}
        {!isEstimateMode && isBackdated(billDate) && oversoldDetailLines.length > 0 && (
          <C15_InfoBanner
            variant="warning"
            message={`Stock warning: ${oversoldDetailLines.join(' • ')}. Add an Opening stock entry dated at the start of your history first.`}
          />
        )}

        {isEstimateMode ? (
          <>
            {isBackdated(estimateDate) && (
              <C15_InfoBanner variant="warning" message={`Backdated entry: ${estimateDate}`} />
            )}
            <div className="grid grid-cols-2 gap-3">
              <C10_FormField
                label="Estimate date"
                type="date"
                value={estimateDate}
                onChange={(e) => setEstimateDate(e.target.value)}
                {...entryDateInputProps()}
              />
              <C10_FormField
                label="Valid until"
                type="date"
                min={estimateDate}
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <C10_FormField
                label="Invoice no. (leave empty for automatic)"
                value={manualNumber}
                onChange={(e) => setManualNumber(e.target.value)}
                placeholder="EST-0042"
              />
              <p className="text-[11px] text-muted px-1">
                Leave empty to auto-generate. Must be unique.
              </p>
            </div>

            <C10_FormField
              label="Notes (optional)"
              value={notes}
              placeholder="Any delivery or rate notes..."
              onChange={(e) => setNotes(e.target.value)}
            />
            <div className="flex flex-col gap-2.5 mt-1">
              <C06_SectionHeader title="Estimate summary" />
              <C14_SummaryCard
                rows={[
                  { label: 'Estimated total', value: formatPKR(totalAmount), tone: 'primary' },
                ]}
              />
            </div>
          </>
        ) : (
          <>
            {isBackdated(billDate) && (
              <C15_InfoBanner variant="warning" message={`Backdated entry: ${billDate}`} />
            )}
            <C10_FormField
              label="Bill date"
              type="date"
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
              {...entryDateInputProps()}
            />
            <div className="grid grid-cols-2 gap-3">
              <C10_FormField
                label="Discount (PKR)"
                type="number"
                min={0}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
              />
              <C10_FormField
                label="Paid amount (PKR)"
                type="number"
                min={0}
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
              />
              <C10_FormField
                label="Due date"
                type="date"
                min={billDate}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <C10_FormField
                label="Invoice no. (leave empty for automatic)"
                value={manualNumber}
                onChange={(e) => setManualNumber(e.target.value)}
                placeholder="INV-0042"
              />
              <p className="text-[11px] text-muted px-1">
                Leave empty to auto-generate. Must be unique.
              </p>
            </div>

            {paidError && (
              <p className="text-[12px] text-danger font-medium -mt-1">{paidError}</p>
            )}

            {/* Bill Summary */}
            <div className="flex flex-col gap-2.5 mt-1">
              <C06_SectionHeader title="Bill summary" />
              <C14_SummaryCard
                rows={[
                  { label: 'Total amount', value: formatPKR(totalAmount), tone: 'primary' },
                  { label: 'Paid amount', value: formatPKR(paidNum), tone: 'primary' },
                  {
                    label: 'Balance / credit',
                    value: formatPKR(balanceAmount),
                    tone: balanceAmount > 0 ? 'warning' : 'primary',
                  },
                ]}
              />
            </div>

            <C15_InfoBanner message="Stock will decrease only after this sale is saved." />
          </>
        )}

        {errorMsg && <p className="text-[12px] text-danger font-medium">{errorMsg}</p>}

        {isEdit ? (
          <div className="mt-auto grid grid-cols-5 gap-3 pt-2">
            <C11_Button
              type="button"
              variant="danger"
              fullWidth
              className="col-span-2 !text-[13px]"
              disabled={saving}
              onClick={handleDelete}
            >
              Void record
            </C11_Button>
            <C11_Button
              type="button"
              fullWidth
              className="col-span-3"
              onClick={handleSave}
              disabled={saving || Boolean(paidError) || editBlocked}
            >
              {saving ? 'Saving...' : 'Update Sale'}
            </C11_Button>
          </div>
        ) : isEstimateMode ? (
          <div className="mt-auto pt-2 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <C11_Button
                type="button"
                variant="soft"
                fullWidth
                onClick={() => handleSaveEstimate(false)}
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save estimate'}
              </C11_Button>
              <C11_Button
                type="button"
                fullWidth
                onClick={() => handleSaveEstimate(true)}
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save and share PDF'}
              </C11_Button>
            </div>
            <C11_Button
              type="button"
              variant="soft"
              fullWidth
              onClick={() => handleSaveEstimate(false, true)}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save and add another'}
            </C11_Button>
          </div>
        ) : (
          <div className="mt-auto pt-2 flex flex-col gap-3">
            <C11_Button onClick={handleSave} disabled={saving || Boolean(paidError)}>
              {saving ? 'Saving...' : 'Save Sale'}
            </C11_Button>
            {!isEdit && (
              <C11_Button
                type="button"
                variant="soft"
                onClick={handleSaveAndAnother}
                disabled={saving || Boolean(paidError) || editBlocked}
              >
                {saving ? 'Saving...' : 'Save and add another'}
              </C11_Button>
            )}
          </div>
        )}
      </div>

      <C13_PickerModal
        open={pickerState?.type === 'customer'}
        title="Select Customer"
        options={customerOptions}
        selectedValue={customerId}
        onSelect={(opt) => setCustomerId(opt.value)}
        onClose={() => setPickerState(null)}
      />

      <C13_PickerModal
        open={pickerState?.type === 'product'}
        title="Select Egg Product"
        options={productOptions}
        selectedValue={
          pickerState?.type === 'product' ? lines[pickerState.lineIndex]?.productId : undefined
        }
        onSelect={(opt) => {
          if (pickerState?.type !== 'product') return;
          const prod = products?.find((p) => p.id === opt.value);
          updateLine(pickerState.lineIndex, {
            productId: opt.value,
            rate: prod ? String(prod.default_sale_rate) : '0',
          });
        }}
        onClose={() => setPickerState(null)}
      />
      <SuccessModal
        open={showSuccess}
        title="Sale saved"
        body={`Sale ${successBillNo} was recorded and stock was updated automatically.`}
        buttonLabel="View bill"
        onAction={() => navigate(createdSaleId ? `/sales/${createdSaleId}` : '/sales', { replace: true })}
      />
    </C01_MobileShell>
  );
}

