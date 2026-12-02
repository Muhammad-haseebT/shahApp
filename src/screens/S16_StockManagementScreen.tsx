import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C02_BottomNav } from '../components/C02_BottomNav';
import { C03_Header } from '../components/C03_Header';
import { C04_SearchInput } from '../components/C04_SearchInput';
import { C05_FilterChip } from '../components/C05_FilterChip';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C09_RecordCard } from '../components/C09_RecordCard';
import { C12_FabButton } from '../components/C12_FabButton';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { useAsyncData } from '../hooks/useAsyncData';
import { useDebounce } from '../hooks/useDebounce';
import { productRepo } from '../repositories';
import { formatStock, getEggsPerTray } from '../lib/eggUnits';
import type { ProductWithStock } from '../types/models';

export function S16_StockManagementScreen() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);
  const [showLowOnly, setShowLowOnly] = useState(false);
  const { data: products, loading } = useAsyncData(() => productRepo.getAllWithStock(), []);

  const filtered = useMemo(() => {
    if (!products) return [];
    const q = debouncedQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (showLowOnly && !p.is_low_stock) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, debouncedQuery, showLowOnly]);

  const [sheetOpen, setSheetOpen] = useState(false);
  const totalItems = products?.length ?? 0;
  const lowStockCount = products?.filter((p) => p.is_low_stock).length ?? 0;

  function getTint(p: ProductWithStock): 'warning' | 'success' {
    return p.is_low_stock ? 'warning' : 'success';
  }

  return (
    <C01_MobileShell>
      <C03_Header title="Stock" variant="list" rightIcon="add" onRightClick={() => setSheetOpen(true)} rightAriaLabel="Add stock entry" />
      <div className="flex-1 px-4 pb-28 flex flex-col gap-3.5">
        <C04_SearchInput value={query} onChange={setQuery} />
        <div className="flex gap-2">
          <C05_FilterChip
            label="Low stock"
            icon="low_stock"
            dotColor="warning"
            active={showLowOnly}
            onClick={() => setShowLowOnly((v) => !v)}
          />
        </div>
        <C06_SectionHeader title="Items" />
        <p className="text-[12px] text-muted -mt-1">
          {totalItems} items — {lowStockCount} low stock
        </p>
        {loading ? (
          <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading stock...</div>
        ) : filtered.length === 0 ? (
          <C16_EmptyState
            title="No items found"
            description="Add your first egg product to track stock."
            actionLabel="Add Item"
            onAction={() => navigate('/stock/entry')}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((p) => (
              <C09_RecordCard
                key={p.id}
                title={p.name}
                subtitle={`In ${formatStock(p.stock_in, getEggsPerTray())} — Out ${formatStock(Math.abs(p.stock_out), getEggsPerTray())}`}
                rightAmount={formatStock(p.stock_qty, getEggsPerTray())}
                status={p.is_low_stock ? 'low_stock' : undefined}
                icon="item"
                tint={getTint(p)}
                amountColor={p.is_low_stock ? 'warning' : 'primary'}
                progressRatio={p.is_low_stock ? p.stock_ratio : undefined}
                onClick={() => navigate(`/stock/${p.id}`)}
              />
            ))}
          </div>
        )}
      </div>
      <C12_FabButton onClick={() => setSheetOpen(true)} ariaLabel="Add item or stock entry" />
      <C02_BottomNav active="stock" />

      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Stock actions"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="bg-surface w-full max-w-[430px] rounded-t-3xl p-5 pb-8 flex flex-col gap-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-border-subtle rounded-full mx-auto mb-1" />
            <h2 className="text-[16px] font-bold text-deep">Update Stock</h2>
            <button
              type="button"
              onClick={() => {
                setSheetOpen(false);
                navigate('/purchases/new');
              }}
              className="w-full text-left bg-soft/60 hover:bg-soft rounded-2xl p-4 flex flex-col gap-0.5"
            >
              <span className="text-[14px] font-bold text-primary">Purchase from supplier</span>
              <span className="text-[12px] text-muted">Record a supplier bill and add stock</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSheetOpen(false);
                navigate('/stock/entry');
              }}
              className="w-full text-left bg-soft/60 hover:bg-soft rounded-2xl p-4 flex flex-col gap-0.5"
            >
              <span className="text-[14px] font-bold text-ink">Adjust stock</span>
              <span className="text-[12px] text-muted">Opening stock, correction, or damage</span>
            </button>
          </div>
        </div>
      )}
    </C01_MobileShell>
  );
}
