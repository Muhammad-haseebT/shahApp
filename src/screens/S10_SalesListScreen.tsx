import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { C01_MobileShell } from "../components/C01_MobileShell";
import { C02_BottomNav } from "../components/C02_BottomNav";
import { C03_Header } from "../components/C03_Header";
import { C04_SearchInput } from "../components/C04_SearchInput";
import { C05_FilterChip } from "../components/C05_FilterChip";
import { C06_SectionHeader } from "../components/C06_SectionHeader";
import { C09_RecordCard } from "../components/C09_RecordCard";
import { C12_FabButton } from "../components/C12_FabButton";
import {
  C13_PickerModal,
  type PickerOption,
} from "../components/C13_PickerModal";
import { C16_EmptyState } from "../components/C16_EmptyState";
import { C17_SkeletonList } from "../components/C17_SkeletonList";
import { useAsyncData } from "../hooks/useAsyncData";
import { useDebounce } from "../hooks/useDebounce";
import {
  addDaysISODate,
  formatDisplayDate,
  formatPKR,
  getTodayISODate,
} from "../lib/formatters";
import { saleRepo } from "../repositories";
import type { ComputedSaleStatus } from "../types/models";

type PeriodFilter = "this_week" | "this_month" | "all";
type StatusFilter = "all" | ComputedSaleStatus;

const PERIOD_OPTIONS: PickerOption[] = [
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
  { value: "all", label: "All time" },
];

export function S10_SalesListScreen() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 200);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("this_month");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const { data: sales, loading } = useAsyncData(() => saleRepo.getAll(true), []);

  const filtered = useMemo(() => {
    if (!sales) return [];
    const today = getTodayISODate();
    const weekStart = addDaysISODate(today, -6);
    const monthPrefix = today.slice(0, 7);
    const q = debouncedQuery.trim().toLowerCase();

    return sales.filter((s) => {
      const isVoid = s.deleted_at !== null;
      if (periodFilter === "this_week" && s.bill_date < weekStart) return false;
      if (periodFilter === "this_month" && !s.bill_date.startsWith(monthPrefix))
        return false;
      // Voided bills only show under the "all" status filter.
      if (isVoid && statusFilter !== "all") return false;
      if (statusFilter !== "all" && s.computed_status !== statusFilter)
        return false;
      if (!q) return true;
      return (
        s.customer_name.toLowerCase().includes(q) ||
        s.bill_no.toLowerCase().includes(q)
      );
    });
  }, [sales, debouncedQuery, periodFilter, statusFilter]);

  const activeRows = useMemo(
    () => filtered.filter((s) => s.deleted_at === null),
    [filtered],
  );
  const voidCount = filtered.length - activeRows.length;

  const totalAmount = useMemo(
    () => activeRows.reduce((sum, s) => sum + s.total_amount, 0),
    [activeRows],
  );

  const periodLabel =
    PERIOD_OPTIONS.find((o) => o.value === periodFilter)?.label ?? "This month";

  return (
    <C01_MobileShell>
      <C03_Header
        title="Sales"
        variant="list"
        onRightClick={() => navigate("/settings")}
        rightAriaLabel="Settings"
      />

      <div className="flex-1 px-4 pb-28 flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] text-muted">
            {activeRows.length} {activeRows.length === 1 ? "sale" : "sales"}{" "}
            {periodLabel.toLowerCase()} - {formatPKR(totalAmount)}
            {voidCount > 0 && (
              <span className="text-muted/70"> (+{voidCount} void)</span>
            )}
          </p>
          <button
            type="button"
            onClick={() => navigate("/estimates")}
            className="min-h-[38px] px-3.5 rounded-xl bg-soft text-primary text-[13px] font-semibold whitespace-nowrap active:scale-[0.98] transition-transform"
          >
            Estimates &gt;
          </button>
        </div>

        <C04_SearchInput value={query} onChange={setQuery} />

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <C05_FilterChip
            label={periodLabel}
            icon="calendar"
            active={periodFilter !== "all"}
            onClick={() => setPeriodPickerOpen(true)}
          />
          {(["all", "paid", "partial", "unpaid", "overdue"] as StatusFilter[]).map((st) => (
            <C05_FilterChip
              key={st}
              label={st === "all" ? "All status" : st.charAt(0).toUpperCase() + st.slice(1)}
              active={statusFilter === st}
              dotColor={
                st === "overdue" || st === "unpaid"
                  ? "danger"
                  : st === "partial"
                    ? "warning"
                    : "primary"
              }
              onClick={() => setStatusFilter(st)}
            />
          ))}
        </div>

        <C06_SectionHeader title="Records" />

        {loading ? (
          <C17_SkeletonList rows={4} />
        ) : filtered.length === 0 ? (
          <C16_EmptyState
            title="No sales found"
            description="Record your first egg sale bill to track stock and customer credit."
            actionLabel="New Sale"
            onAction={() => navigate("/sales/new")}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((sale) => {
              const isVoid = sale.deleted_at !== null;
              return (
                <C09_RecordCard
                  key={sale.id}
                  title={sale.customer_name}
                  subtitle={`${sale.bill_no} - ${formatDisplayDate(sale.bill_date)}`}
                  rightAmount={formatPKR(sale.total_amount)}
                  status={isVoid ? "void" : sale.computed_status}
                  icon="sale"
                  tint={
                    isVoid
                      ? "neutral"
                      : sale.computed_status === "overdue" ||
                          sale.computed_status === "unpaid"
                        ? "danger"
                        : sale.computed_status === "partial"
                          ? "warning"
                          : "success"
                  }
                  onClick={() => navigate(`/sales/${sale.id}`)}
                />
              );
            })}
          </div>
        )}
      </div>

      <C12_FabButton
        onClick={() => navigate("/sales/new")}
        ariaLabel="Create new sale"
      />
      <C02_BottomNav active="sale" />

      <C13_PickerModal
        open={periodPickerOpen}
        title="Filter by Period"
        options={PERIOD_OPTIONS}
        selectedValue={periodFilter}
        onSelect={(opt) => setPeriodFilter(opt.value as PeriodFilter)}
        onClose={() => setPeriodPickerOpen(false)}
      />
    </C01_MobileShell>
  );
}
