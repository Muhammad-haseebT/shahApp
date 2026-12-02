import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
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
import {
  EGG_BILL_UNITS,
  EGG_PRODUCT_ID,
  getLastUsedUnit,
  getUnitPackSize,
  normalizeEggUnit,
  setLastUsedUnit,
  type EggBillUnit,
} from '../lib/eggUnits';
import { entryDateInputProps, isBackdated } from '../lib/entryDates';
import { addDaysISODate, formatPKR, getTodayISODate, toIntegerPKR } from '../lib/formatters';
import { getInvoiceSettings } from '../lib/invoiceSettings';
import { customerRepo, estimateRepo, productRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

interface EstimateLineDraft {
  productId: string;
  unit: EggBillUnit;
  quantity: string;
  rate: string;
}

export function NewEstimateScreen() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);

  const { data: customers } = useAsyncData(() => customerRepo.getAllWithBalances(), []);
  const { data: products } = useAsyncData(() => productRepo.getAllWithStock(), []);

  const eggsPerTray = getUnitPackSize('tray');
  const validDays = getInvoiceSettings().estimate_valid_days ?? 7;

  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [estimateDate, setEstimateDate] = useState(getTodayISODate());
  const [validUntil, setValidUntil] = useState(addDaysISODate(getTodayISODate(), validDays));
  const [manualNumber, setManualNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<EstimateLineDraft[]>([
    { productId: EGG_PRODUCT_ID, unit: getLastUsedUnit(), quantity: '1', rate: '0' },
  ]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  useUnsavedChanges(Boolean(customerName.trim() || notes.trim() || lines.some((l) => Number(l.rate) > 0)));
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);

  useEffect(() => {
    if (isEdit && id) {
      void estimateRepo.getByIdWithItems(id).then((detail) => {
        if (!detail) return;
        setCustomerId(detail.estimate.customer_id);
        setCustomerName(detail.estimate.customer_name);
        setEstimateDate(detail.estimate.estimate_date);
        setValidUntil(detail.estimate.valid_until);
        setManualNumber(detail.estimate.estimate_no);
        setNotes(detail.estimate.notes);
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
    if (!isEdit && products && products.length > 0) {
      setLines((prev) =>
        prev.map((line, idx) => {
          if (idx !== 0 || line.rate !== '0') return line;
          const found = products.find((p) => p.id === EGG_PRODUCT_ID) ?? products[0];
          return { ...line, productId: found.id, rate: String(found.default_sale_rate) };
        })
      );
    }
  }, [products, isEdit]);

  const computedLines = lines.map((line) => {
    const qtyNum = Math.max(0, toIntegerPKR(line.quantity));
    const rateNum = Math.max(0, toIntegerPKR(line.rate));
    return { ...line, qtyNum, rateNum, lineTotal: qtyNum * rateNum };
  });

  const totalAmount = computedLines.reduce((sum, l) => sum + l.lineTotal, 0);

  const customerOptions: PickerOption[] = [
    { value: '__walkin__', label: 'Walk-in Customer (type name)' },
    ...(customers ?? []).map((c) => ({ value: c.id, label: c.name, subtitle: c.phone })),
  ];

  // Single fresh line used by "Save and add another"
  const createDefaultLine = (): EstimateLineDraft => {
    const prod = products?.find((p) => p.id === EGG_PRODUCT_ID) ?? products?.[0];
    return {
      productId: prod?.id ?? EGG_PRODUCT_ID,
      unit: 'tray',
      quantity: '1',
      rate: prod ? String(prod.default_sale_rate) : '0',
    };
  };

  const performSave = async (andAnother: boolean) => {
    setErrorMsg(null);
    const validLines = computedLines.filter((l) => l.qtyNum > 0);
    if (validLines.length === 0) {
      setErrorMsg('Please enter at least one item with quantity > 0.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        customer_id: customerId,
        customer_name: customerName.trim() || 'Walk-in Customer',
        estimate_date: estimateDate,
        valid_until: validUntil,
        manual_number: manualNumber.trim() || undefined,
        notes,
        items: validLines.map((l) => ({
          product_id: l.productId,
          unit: l.unit,
          pack_size: getUnitPackSize(l.unit),
          quantity: l.qtyNum,
          rate: l.rateNum,
        })),
      };
      if (isEdit && id) {
        const saved = await estimateRepo.updateEstimate(id, payload, user);
        showToast('Estimate updated.');
        navigate(`/estimates/${saved.id}`, { replace: true });
        return;
      }
      const saved = await estimateRepo.createEstimate(payload, user);
      if (andAnother) {
        // Stay on the screen: reset entry fields, keep dates + customer
        showToast(`Estimate ${saved.estimate_no} saved. Ready for the next estimate.`);
        setLines([createDefaultLine()]);
        setNotes('');
        setManualNumber('');
      } else {
        showToast('Estimate saved.');
        navigate(`/estimates/${saved.id}`, { replace: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save estimate.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    await performSave(false);
  };

  const handleSaveAndAnother = () => {
    void performSave(true);
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header title={isEdit ? 'Edit Estimate' : 'New Estimate'} backTo="/estimates" />

      <form onSubmit={handleSave} className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-muted">Customer (optional)</span>
            <button
              type="button"
              onClick={() => setCustomerPickerOpen(true)}
              className="text-[12px] font-semibold text-primary"
            >
              Pick saved customer
            </button>
          </div>
          <C10_FormField
            label="Customer / Walk-in name"
            value={customerName}
            onChange={(e) => {
              setCustomerName(e.target.value);
              setCustomerId(null);
            }}
            placeholder="Walk-in Customer"
          />
        </div>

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
            placeholder="INV-0042"
          />
          <p className="text-[11px] text-muted px-1">Leave empty to auto-generate. Must be unique.</p>
        </div>

        <C06_SectionHeader title="Items" />
        {lines.map((line, idx) => (
          <div key={idx} className="bg-surface rounded-2xl p-3.5 shadow-card flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-deep">Egg (#{idx + 1})</span>
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-[12px] text-danger font-semibold"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {EGG_BILL_UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    setLastUsedUnit(u);
                    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, unit: u } : l)));
                  }}
                  className={`min-h-[40px] rounded-xl text-[12px] font-semibold border ${
                    line.unit === u
                      ? 'bg-soft border-primary text-primary'
                      : 'bg-surface border-border-subtle text-muted'
                  }`}
                >
                  {u === 'crate' ? `Crate (${getUnitPackSize('crate')})` : u === 'tray' ? `Tray (${eggsPerTray} pcs)` : 'Pc (1)'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <C10_FormField
                label="Quantity"
                type="number"
                min={1}
                value={line.quantity}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l))
                  )
                }
              />
              <C10_FormField
                label="Rate (PKR)"
                type="number"
                min={0}
                value={line.rate}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, rate: e.target.value } : l))
                  )
                }
              />
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={() =>
            setLines((prev) => [
              ...prev,
              { productId: EGG_PRODUCT_ID, unit: 'tray', quantity: '1', rate: prev[0]?.rate || '0' },
            ])
          }
          className="text-[13px] font-semibold text-primary text-left"
        >
          + Add another item
        </button>

        <C10_FormField
          label="Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Estimated rate / delivery note"
        />

        <C14_SummaryCard
          rows={[{ label: 'Estimated Total', value: formatPKR(totalAmount), tone: 'primary' }]}
        />

        {errorMsg && <p className="text-[12px] text-danger">{errorMsg}</p>}

        <div className="mt-auto pt-2 flex flex-col gap-3">
          <C11_Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : isEdit ? 'Update estimate' : 'Save estimate'}
          </C11_Button>
          {!isEdit && (
            <C11_Button type="button" variant="soft" onClick={handleSaveAndAnother} disabled={saving}>
              {saving ? 'Saving...' : 'Save and add another'}
            </C11_Button>
          )}
        </div>
      </form>

      <C13_PickerModal
        open={customerPickerOpen}
        title="Select Customer"
        options={customerOptions}
        selectedValue={customerId ?? '__walkin__'}
        onSelect={(opt) => {
          if (opt.value === '__walkin__') {
            setCustomerId(null);
            setCustomerName('');
          } else {
            setCustomerId(opt.value);
            setCustomerName(opt.label);
          }
        }}
        onClose={() => setCustomerPickerOpen(false)}
      />
    </C01_MobileShell>
  );
}
