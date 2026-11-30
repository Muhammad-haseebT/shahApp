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
import { saleRepo, estimateRepo } from "../repositories";
import type { ComputedSaleStatus, EstimateStatus } from "../types/models";

type ListTab = "sales" | "estimates";
type PeriodFilter = "this_week" | "this_month" | "all";
type StatusFilter = "all" | ComputedSaleStatus;
type EstimateStatusFilter = "all" | EstimateStatus;

const PERIOD_OPTIONS: PickerOption[] = [
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
  { value: "all", label: "All time" },
];

export function S10_SalesListScreen() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ListTab>("sales");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 200);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("this_month");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [estStatusFilter, setEstStatusFilter] = useState<EstimateStatusFilter>("all");
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const { data: sales, loading: salesLoading } = useAsyncData(() => saleRepo.getAll(), []);
  const { data: estimates, loading: estLoading } = useAsyncData(() => estimateRepo.getAll(), []);
  const loading = activeTab === "sales" ? salesLoading : estLoading;

  const filtered = useMemo(() => {
    if (!sales) return [];
    const today = getTodayISODate();
    const weekStart = addDaysISODate(today, -6);
    const monthPrefix = today.slice(0, 7);
    const q = debouncedQuery.trim().toLowerCase();

    return sales.filter((s) => {
      if (periodFilter === "this_week" && s.bill_date < weekStart) return false;
      if (periodFilter === "this_month" && !s.bill_date.startsWith(monthPrefix))
        return false;
      if (statusFilter !== "all" && s.computed_status !== statusFilter)
        return false;
      if (!q) return true;
      return (
        s.customer_name.toLowerCase().includes(q) ||
        s.bill_no.toLowerCase().includes(q)
      );
    });
  }, [sales, debouncedQuery, periodFilter, statusFilter]);

  const totalAmount = useMemo(
    () => filtered.reduce((sum, s) => sum + s.total_amount, 0),
    [filtered],
  );

  const filteredEstimates = useMemo(() => {
    if (!estimates) return [];
    const today = getTodayISODate();
    const weekStart = addDaysISODate(today, -6);
    const monthPrefix = today.slice(0, 7);
    const q = debouncedQuery.trim().toLowerCase();

    return estimates.filter((e) => {
      if (periodFilter === "this_week" && e.estimate_date < weekStart) return false;
      if (periodFilter === "this_month" && !e.estimate_date.startsWith(monthPrefix))
        return false;
      if (estStatusFilter !== "all" && e.status !== estStatusFilter) return false;
      if (!q) return true;
      return (
        e.customer_name.toLowerCase().includes(q) ||
        e.estimate_no.toLowerCase().includes(q)
      );
    });
  }, [estimates, debouncedQuery, periodFilter, estStatusFilter]);

  const estimatesTotal = useMemo(
    () => filteredEstimates.reduce((sum, e) => sum + e.total_amount, 0),
    [filteredEstimates],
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
        <div role="tablist" aria-label="Sales or Estimates" className="grid grid-cols-2 bg-soft p-1 rounded-xl">
          {(
            [
              { key: "sales", label: "Sales" },
              { key: "estimates", label: "Estimates" },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={activeTab === t.key}
              onClick={() => setActiveTab(t.key)}
              className={`min-h-[38px] rounded-lg text-[13px] font-semibold transition-colors ${
                activeTab === t.key ? "bg-surface text-primary shadow-card" : "text-muted"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <C04_SearchInput value={query} onChange={setQuery} />

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <C05_FilterChip
            label={periodLabel}
            icon="calendar"
            active={periodFilter !== "all"}
            onClick={() => setPeriodPickerOpen(true)}
          />
          {activeTab === "sales"
            ? (["all", "paid", "partial", "unpaid", "overdue"] as StatusFilter[]).map((st) => (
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
              ))
            : (["all", "open", "converted", "cancelled"] as EstimateStatusFilter[]).map((st) => (
                <C05_FilterChip
                  key={st}
                  label={st === "all" ? "All status" : st.charAt(0).toUpperCase() + st.slice(1)}
                  active={estStatusFilter === st}
                  dotColor={
                    st === "cancelled" ? "danger" : st === "open" ? "warning" : "primary"
                  }
                  onClick={() => setEstStatusFilter(st)}
                />
              ))}
        </div>

        <C06_SectionHeader title={activeTab === "sales" ? "Records" : "Estimates"} />

        {activeTab === "sales" ? (
          <>
            <p className="text-[12px] text-muted -mt-1">
              {filtered.length} {filtered.length === 1 ? "sale" : "sales"}{" "}
              {periodLabel.toLowerCase()} - {formatPKR(totalAmount)}
            </p>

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
                {filtered.map((sale) => (
                  <C09_RecordCard
                    key={sale.id}
                    title={sale.customer_name}
                    subtitle={`${sale.bill_no} - ${formatDisplayDate(sale.bill_date)}`}
                    rightAmount={formatPKR(sale.total_amount)}
                    status={sale.computed_status}
                    icon="sale"
                    tint={
                      sale.computed_status === "overdue" ||
                      sale.computed_status === "unpaid"
                        ? "danger"
                        : sale.computed_status === "partial"
                          ? "warning"
                          : "success"
                    }
                    onClick={() => navigate(`/sales/${sale.id}`)}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-[12px] text-muted -mt-1">
              {filteredEstimates.length}{" "}
              {filteredEstimates.length === 1 ? "estimate" : "estimates"}{" "}
              {periodLabel.toLowerCase()} - {formatPKR(estimatesTotal)}
            </p>

            {loading ? (
              <C17_SkeletonList rows={4} />
            ) : filteredEstimates.length === 0 ? (
              <C16_EmptyState
                title="No estimates found"
                description="Create a quotation without affecting stock or customer balances."
                actionLabel="New Estimate"
                onAction={() => navigate("/sales/new?type=estimate")}
              />
            ) : (
              <div className="flex flex-col gap-3">
                {filteredEstimates.map((est) => (
                  <C09_RecordCard
                    key={est.id}
                    title={est.customer_name}
                    subtitle={`${est.estimate_no} • ${formatDisplayDate(est.estimate_date)} • ${est.status.toUpperCase()}`}
                    rightAmount={formatPKR(est.total_amount)}
                    icon="sale"
                    tint={est.status === "converted" ? "success" : "warning"}
                    onClick={() => navigate(`/estimates/${est.id}`)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <C12_FabButton
        onClick={() =>
          navigate(activeTab === "estimates" ? "/sales/new?type=estimate" : "/sales/new")
        }
        ariaLabel={activeTab === "estimates" ? "Create new estimate" : "Create new sale"}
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
