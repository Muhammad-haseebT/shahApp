import { useEffect, useState } from 'react';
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
import { addDaysISODate, formatPKR, getTodayISODate, toIntegerPKR } from '../lib/formatters';
import { customerRepo, productRepo, saleRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import { SuccessModal } from './SuccessModal';
import {
  EGG_PRODUCT_ID,
  getEggsPerTray,
  type EggBillUnit,
} from '../lib/eggUnits';

interface SaleLineDraft {
  productId: string;
  unit: EggBillUnit;
  quantity: string;
  rate: string;
}

export function S11_NewSaleScreen() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);

  const { data: customers } = useAsyncData(() => customerRepo.getAllWithBalances(), []);
  const { data: products } = useAsyncData(() => productRepo.getAllWithStock(), []);

  const [customerId, setCustomerId] = useState('');
  const eggsPerTray = getEggsPerTray();
  const [lines, setLines] = useState<SaleLineDraft[]>([
    { productId: searchParams.get('productId') ?? EGG_PRODUCT_ID, unit: 'tray', quantity: '1', rate: '0' },
  ]);
  const [paidAmount, setPaidAmount] = useState('0');
  const [dueDate, setDueDate] = useState(addDaysISODate(getTodayISODate(), 7));
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [successBillNo, setSuccessBillNo] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [pickerState, setPickerState] = useState<
    { type: 'customer' } | { type: 'product'; lineIndex: number } | null
  >(null);

  // Prefill edit data
  useEffect(() => {
    if (isEdit && id) {
      void saleRepo.getByIdWithItems(id).then((detail) => {
        if (!detail) return;
        setCustomerId(detail.sale.customer_id);
        setDueDate(detail.sale.due_date);
        setPaidAmount(String(detail.sale.paid_amount));
        if (detail.items.length > 0) {
          setLines(
            detail.items.map((item) => ({
              productId: item.product_id,
              unit: item.unit === 'piece' || item.unit === 'pcs' ? 'piece' : 'tray',
              quantity: String(item.quantity),
              rate: String(item.rate),
            }))
          );
        }
      });
    }
  }, [id, isEdit]);

  useEffect(() => {
    if (!isEdit && customers && customers.length > 0 && !customerId) {
      setCustomerId(customers[0].id);
    }
  }, [customers, customerId, isEdit]);

  useEffect(() => {
    if (!isEdit && products && products.length > 0) {
      setLines((prev) =>
        prev.map((line, idx) => {
          if (idx !== 0) return line;
          const targetId = line.productId || products[0].id;
          const found = products.find((p) => p.id === targetId);
          if (!found) return line;
          if (!line.productId || line.rate === '0') {
            return { ...line, productId: found.id, rate: String(found.default_sale_rate) };
          }
          return line;
        })
      );
    }
  }, [products, isEdit]);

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

  const totalAmount = computedLines.reduce((sum, l) => sum + l.lineTotal, 0);
  const paidNum = Math.max(0, Math.min(totalAmount, toIntegerPKR(paidAmount)));
  const balanceAmount = totalAmount - paidNum;

  const customerOptions: PickerOption[] = (customers ?? []).map((c) => ({
    value: c.id,
    label: c.name,
    subtitle: `${c.phone} • Bal: ${formatPKR(c.balance_receivable)}`,
  }));

  const productOptions: PickerOption[] = (products ?? []).map((p) => ({
    value: p.id,
    label: p.name,
    subtitle: `Stock: ${p.stock_qty} ${p.unit} • Rate: ${formatPKR(p.default_sale_rate)}`,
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

  const handleRemoveLine = (index: number) => {
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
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

    const oversoldLines = computedLines.filter(
      (l) => l.product && l.qtyNum > l.product.stock_qty
    );
    if (oversoldLines.length > 0) {
      const details = oversoldLines
        .map(
          (l) =>
            `${l.product!.name}: entered ${l.qtyNum} ${l.product!.unit}, current stock is ${l.product!.stock_qty} ${l.product!.unit}`
        )
        .join('\n');
      if (!confirm(`Stock warning:\n${details}\n\nContinue anyway?`)) {
        return;
      }
    }

    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        customer_id: customerId,
        due_date: dueDate,
        paid_amount: paidNum,
        items: computedLines.map((l) => ({
          product_id: l.productId || EGG_PRODUCT_ID,
          quantity: l.qtyNum,
          rate: l.rateNum,
          unit: l.unit,
          pack_size: l.unit === 'tray' ? eggsPerTray : 1,
        })),
      };

      if (isEdit && id) {
        await saleRepo.updateSale(id, payload, user);
        showToast('Sale bill updated.');
        navigate(`/sales/${id}`, { replace: true });
      } else {
        const created = await saleRepo.createSale(payload, user);
        setSuccessBillNo(created.bill_no);
        setShowSuccess(true);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save sale.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isEdit || !id) return;
    if (!confirm('Delete this sale bill? Linked stock movements will be reversed.')) return;
    setSaving(true);
    try {
      await saleRepo.softDelete(id, user);
      showToast('Sale bill deleted.');
      navigate('/sales', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete sale.');
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header
        title={isEdit ? 'Edit Sale' : 'New Sale'}
        backTo={isEdit && id ? `/sales/${id}` : '/sales'}
      />

      <div className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField
          label="Customer"
          value={selectedCustomer?.name ?? 'Select customer...'}
          onTapSelect={() => setPickerState({ type: 'customer' })}
        />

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
              <span className="block text-[12px] font-medium text-muted">Unit (Egg)</span>
              <div className="grid grid-cols-2 gap-2">
                {(['tray', 'piece'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => updateLine(index, { unit: u })}
                    className={`min-h-[44px] rounded-xl text-[14px] font-semibold border transition-colors ${
                      line.unit === u
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-ink border-border-subtle'
                    }`}
                  >
                    {u === 'tray' ? `Tray (${eggsPerTray} eggs)` : 'Piece (1 egg)'}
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
              <C10_FormField
                label="Rate (PKR)"
                type="number"
                min={0}
                value={line.rate}
                onChange={(e) => updateLine(index, { rate: e.target.value })}
              />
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

        <div className="grid grid-cols-2 gap-3">
          <C10_FormField
            label="Paid amount (PKR)"
            type="number"
            min={0}
            max={totalAmount}
            value={paidAmount}
            onChange={(e) => setPaidAmount(e.target.value)}
          />
          <C10_FormField
            label="Due date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>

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
              Delete record
            </C11_Button>
            <C11_Button
              type="button"
              fullWidth
              className="col-span-3"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Update Sale'}
            </C11_Button>
          </div>
        ) : (
          <div className="mt-auto pt-2">
            <C11_Button onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save Sale'}
            </C11_Button>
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
        buttonLabel="Back to sales"
        onAction={() => navigate('/sales', { replace: true })}
      />
    </C01_MobileShell>
  );
}

