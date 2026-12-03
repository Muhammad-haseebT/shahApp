import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { StockActionSheet } from '../components/StockActionSheet';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C04_SearchInput } from '../components/C04_SearchInput';
import { C07_StatusChip } from '../components/C07_StatusChip';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C11_Button } from '../components/C11_Button';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { useAsyncData } from '../hooks/useAsyncData';
import { useDebounce } from '../hooks/useDebounce';
import { formatDisplayDate } from '../lib/formatters';
import { productRepo } from '../repositories';
import { formatStock, getEggsPerTray } from '../lib/eggUnits';

export function S17_ItemStockHistoryScreen() {
  const { id } = useParams<{ id: string }>();
  const [sheetOpen, setSheetOpen] = useState(false);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);

  const { data: product, loading: loadingProd } = useAsyncData(() => productRepo.getByIdWithStock(id!), [id]);
  const { data: movements, loading: loadingMov } = useAsyncData(() => productRepo.getMovementsByProduct(id!), [id]);

  const filteredMovements = useMemo(() => {
    if (!movements) return [];
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return movements;
    return movements.filter(
      (m) =>
        m.party_name.toLowerCase().includes(q) ||
        m.note.toLowerCase().includes(q) ||
        m.reason.toLowerCase().includes(q)
    );
  }, [movements, debouncedQuery]);

  const loading = loadingProd || loadingMov;

  if (loading) return (
    <C01_MobileShell><C03_Header title="Stock History" backTo="/stock" /><div className="px-4 pt-6 text-sm text-muted">Loading...</div></C01_MobileShell>
  );

  if (!product) return (
    <C01_MobileShell><C03_Header title="Stock History" backTo="/stock" /><div className="px-4 pt-6"><C16_EmptyState title="Item not found" description="This product may have been deleted." /></div></C01_MobileShell>
  );

  return (
    <C01_MobileShell>
      <C03_Header title={product.name} backTo="/stock" />
      <div className="flex-1 px-4 pb-8 flex flex-col gap-4">
        {/* Quantity Card */}
        <div className="bg-surface rounded-2xl p-4 shadow-card">
          <div className="flex items-start justify-between">
            <span className="text-[14px] text-muted">Quantity remaining</span>
            {product.is_low_stock && <C07_StatusChip status="low_stock" />}
          </div>
          <p className={`text-[28px] font-bold mt-2 ${product.is_low_stock ? 'text-warning' : 'text-primary'}`}>
            {formatStock(product.stock_qty, getEggsPerTray())}
          </p>
          {product.is_low_stock && (
            <div className="mt-3 w-full h-2 rounded-full bg-border-subtle overflow-hidden">
              <div className="h-full rounded-full bg-warning" style={{ width: `${Math.round(product.stock_ratio * 100)}%` }} />
            </div>
          )}
        </div>

        {/* Movement History */}
        <C06_SectionHeader title="Stock history" />
        <C04_SearchInput value={query} onChange={setQuery} placeholder="Search movements..." />
        {filteredMovements.length === 0 ? (
          <C16_EmptyState
            title="No movements found"
            description="Stock movements from sales, purchases, and manual adjustments will appear here."
            icon="item"
          />
        ) : (
          <div className="flex flex-col gap-3">
            {filteredMovements.map((m) => {
              const isIn = m.quantity > 0;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (m.reference_type === 'sale' && m.reference_id) navigate(`/sales/${m.reference_id}`);
                    else if (m.reference_type === 'purchase' && m.reference_id) navigate(`/purchases/${m.reference_id}`);
                  }}
                  className="w-full text-left bg-surface rounded-2xl px-4 py-3.5 shadow-card flex items-center gap-3"
                >
                  <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 font-bold text-[14px] ${isIn ? 'bg-soft text-primary' : 'bg-danger-bg text-danger'}`}>
                    {isIn ? '+' : '−'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-ink truncate">{m.party_name}</p>
                    <p className="text-[12px] text-muted mt-0.5">{formatDisplayDate(m.movement_date)} • {isIn ? '+' : '-'}{formatStock(Math.abs(m.quantity), getEggsPerTray())}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Action Row */}
        <div className="mt-auto grid grid-cols-2 gap-3 pt-2">
          <C11_Button size="md" onClick={() => setSheetOpen(true)}>Add / Adjust stock</C11_Button>
          <C11_Button size="md" variant="soft" onClick={() => navigate(`/sales/new?productId=${id}`)}>Record sale</C11_Button>
        </div>
      </div>
      <StockActionSheet open={sheetOpen} onClose={() => setSheetOpen(false)} productId={id} />
    </C01_MobileShell>
  );
}
