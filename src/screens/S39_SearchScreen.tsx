import { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C07_StatusChip } from '../components/C07_StatusChip';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { Icon } from '../components/Icon';
import { useAsyncData } from '../hooks/useAsyncData';
import { formatDisplayDate, formatPKR, formatPartyBalance } from '../lib/formatters';
import { formatStock, getEggsPerTray } from '../lib/eggUnits';
import { customerRepo, estimateRepo, productRepo, saleRepo } from '../repositories';

function useDebounce<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function S39_SearchScreen() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const debouncedQuery = useDebounce(query, 300);

  useEffect(() => {
    const trimmed = query.trim();
    const current = searchParams.get('q') ?? '';
    if (trimmed !== current) {
      setSearchParams(trimmed ? { q: trimmed } : {}, { replace: true });
    }
  }, [query, searchParams, setSearchParams]);

  const { data: customers } = useAsyncData(() => customerRepo.getAllWithBalances(), []);
  const { data: sales } = useAsyncData(() => saleRepo.getAll(), []);
  const { data: estimates } = useAsyncData(() => estimateRepo.getAll(), []);
  const { data: products } = useAsyncData(() => productRepo.getAllWithStock(), []);

  const q = debouncedQuery.toLowerCase().trim();

  const filteredCustomers = useMemo(() => {
    if (!q) return customers?.slice(0, 3) ?? [];
    return (customers ?? []).filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
    );
  }, [customers, q]);

  const filteredSales = useMemo(() => {
    if (!q) return sales?.slice(0, 3) ?? [];
    return (sales ?? []).filter(
      (s) =>
        s.bill_no.toLowerCase().includes(q) ||
        s.customer_name.toLowerCase().includes(q) ||
        s.bill_date.includes(q)
    );
  }, [sales, q]);

  const filteredEstimates = useMemo(() => {
    if (!q) return estimates?.slice(0, 3) ?? [];
    return (estimates ?? []).filter(
      (e) =>
        e.estimate_no.toLowerCase().includes(q) ||
        e.customer_name.toLowerCase().includes(q) ||
        e.estimate_date.includes(q)
    );
  }, [estimates, q]);

  const filteredProducts = useMemo(() => {
    if (!q) return products?.slice(0, 3) ?? [];
    return (products ?? []).filter((p) => p.name.toLowerCase().includes(q));
  }, [products, q]);

  const hasResults =
    filteredCustomers.length > 0 ||
    filteredSales.length > 0 ||
    filteredEstimates.length > 0 ||
    filteredProducts.length > 0;
  const showNoResults = q.length > 0 && !hasResults;

  const handleClear = useCallback(() => setQuery(''), []);

  return (
    <C01_MobileShell>
      <C03_Header title="Search" backTo="/dashboard" />

      <div className="flex-1 px-4 pb-8 flex flex-col gap-4">
        {/* Search input */}
        <div className="relative">
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary rounded-l-full" />
          <input
            type="search"
            inputMode="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search records..."
            aria-label="Search records"
            className="w-full pl-5 pr-4 py-3 rounded-xl bg-soft text-[14px] text-ink placeholder-muted outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        {/* Clear link */}
        {query.length > 0 && (
          <div className="flex justify-end -mt-2">
            <button
              type="button"
              onClick={handleClear}
              className="text-[12px] font-semibold text-primary min-h-[44px] px-2"
            >
              Clear
            </button>
          </div>
        )}

        {showNoResults ? (
          <div className="flex flex-col items-center pt-16 gap-4">
            <C16_EmptyState
              title="No results found"
              description="Try a customer, supplier, item, date or month."
            />
            <button
              type="button"
              onClick={handleClear}
              className="mt-2 bg-primary text-white text-[14px] font-semibold px-8 py-2 rounded-full min-h-[44px]"
            >
              Clear search
            </button>
          </div>
        ) : (
          <>
            {/* Customers section */}
            {filteredCustomers.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-1 h-4 bg-primary rounded-full" />
                  <span className="text-[14px] font-semibold text-primary">Customers</span>
                </div>
                {filteredCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => navigate(`/customers/${c.id}`)}
                    className="bg-surface rounded-2xl p-3 flex items-center gap-3 text-left min-h-[62px] w-full"
                  >
                    <div className="w-9 h-9 rounded-full bg-danger-bg flex items-center justify-center shrink-0">
                      <Icon name="customer" size={18} className="text-danger" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-ink truncate">{c.name}</p>
                      <p className="text-[12px] text-muted truncate">
                        Customer — {c.computed_status === 'paid' ? 'Settled' : c.computed_status === 'advance' ? formatPartyBalance(c.balance_receivable) : `Pending ${formatPKR(c.balance_receivable)}`}
                      </p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <span className="text-[14px] font-semibold text-ink">{formatPartyBalance(c.balance_receivable)}</span>
                      <C07_StatusChip status={c.computed_status} />
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Sales section */}
            {filteredSales.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-1 h-4 bg-primary rounded-full" />
                  <span className="text-[14px] font-semibold text-primary">Sales</span>
                </div>
                {filteredSales.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => navigate(`/sales/${s.id}`)}
                    className="bg-surface rounded-2xl p-3 flex items-center gap-3 text-left min-h-[62px] w-full"
                  >
                    <div className="w-9 h-9 rounded-full bg-soft flex items-center justify-center shrink-0">
                      <Icon name="sale" size={18} className="text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-ink truncate">
                        {s.bill_no} — {s.customer_name}
                      </p>
                      <p className="text-[12px] text-muted truncate">Sale — {formatDisplayDate(s.bill_date)}</p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <span className="text-[14px] font-semibold text-ink">{formatPKR(s.total_amount)}</span>
                      <C07_StatusChip status={s.computed_status} />
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Estimates section */}
            {filteredEstimates.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-1 h-4 bg-primary rounded-full" />
                  <span className="text-[14px] font-semibold text-primary">Estimates</span>
                </div>
                {filteredEstimates.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => navigate(`/estimates/${e.id}`)}
                    className="bg-surface rounded-2xl p-3 flex items-center gap-3 text-left min-h-[62px] w-full"
                  >
                    <div className="w-9 h-9 rounded-full bg-warning-bg flex items-center justify-center shrink-0">
                      <Icon name="sale" size={18} className="text-warning" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-ink truncate">
                        {e.estimate_no} — {e.customer_name}
                      </p>
                      <p className="text-[12px] text-muted truncate">Estimate — {formatDisplayDate(e.estimate_date)}</p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <span className="text-[14px] font-semibold text-ink">{formatPKR(e.total_amount)}</span>
                      <span className="text-[11px] font-semibold uppercase text-muted bg-soft px-2 py-0.5 rounded-full">
                        {e.status}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Items section */}
            {filteredProducts.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-1 h-4 bg-primary rounded-full" />
                  <span className="text-[14px] font-semibold text-primary">Items</span>
                </div>
                {filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => navigate(`/stock/${p.id}`)}
                    className="bg-surface rounded-2xl p-3 flex items-center gap-3 text-left min-h-[62px] w-full"
                  >
                    <div className="w-9 h-9 rounded-full bg-warning-bg flex items-center justify-center shrink-0">
                      <Icon name="item" size={18} className="text-warning" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-ink truncate">{p.name}</p>
                      <p className="text-[12px] text-muted truncate">
                        Stock — {formatStock(p.stock_qty, getEggsPerTray())} remaining
                      </p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <span className="text-[14px] font-semibold text-ink">
                        {formatStock(p.stock_qty, getEggsPerTray())}
                      </span>
                      {p.is_low_stock && (
                        <span className="text-[11px] font-semibold text-warning bg-warning-bg px-2 py-0.5 rounded-full">
                          Low Stock
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Default empty state when no query and no data yet */}
            {!q && !hasResults && (
              <p className="text-center text-[13px] text-muted mt-8">Start typing to search…</p>
            )}
          </>
        )}
      </div>
    </C01_MobileShell>
  );
}
