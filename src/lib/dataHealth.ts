export interface DataHealthParty {
  id: string;
  opening_balance: number;
  deleted_at?: string | null;
}

export interface DataHealthBill {
  id: string;
  bill_no: string;
  bill_date: string;
  created_at: string;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  status: string;
  initial_paid?: number | null;
  deleted_at: string | null;
  customer_id?: string | null;
  supplier_id?: string | null;
}

export interface DataHealthPayment {
  id: string;
  party_type: 'customer' | 'supplier';
  party_id: string;
  amount: number;
  deleted_at: string | null;
}

export interface DataHealthSetting {
  id: string;
  key: string;
  value: unknown;
  business_id?: string;
  updated_at?: string;
  deleted_at: string | null;
}

export interface DataHealthInput {
  customers: DataHealthParty[];
  suppliers: DataHealthParty[];
  sales: DataHealthBill[];
  purchases: DataHealthBill[];
  payments: DataHealthPayment[];
  appSettings: DataHealthSetting[];
  today?: string;
}

export interface DataHealthIssue {
  code:
    | 'missing_initial_paid'
    | 'initial_paid_out_of_range'
    | 'stale_bill_cache'
    | 'duplicate_bill_no'
    | 'duplicate_setting_key'
    | 'orphan_bill'
    | 'negative_payment'
    | 'party_total_identity';
  severity: 'error' | 'warning';
  ref: string;
  detail: string;
}

export interface DataHealthResult {
  ok: boolean;
  issues: DataHealthIssue[];
  checked: {
    parties: number;
    bills: number;
    payments: number;
  };
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function resolveOpeningPolicy(appSettings: DataHealthSetting[]): 'first' | 'last' {
  const byNewest = (a: DataHealthSetting, b: DataHealthSetting) =>
    cmpStr(String(b.updated_at ?? ''), String(a.updated_at ?? '')) ||
    cmpStr(b.id, a.id);

  const invoiceRows = appSettings
    .filter((s) => s.deleted_at === null && s.key === 'invoice_settings')
    .sort(byNewest);

  if (invoiceRows.length > 0) {
    let val = invoiceRows[0].value;
    if (typeof val === 'string') {
      try {
        val = JSON.parse(val);
      } catch {
        return 'last';
      }
    }
    if (val && typeof val === 'object') {
      const p = (val as { payment_allocation_opening?: unknown }).payment_allocation_opening;
      return p === 'first' ? 'first' : 'last';
    }
    return 'last';
  }

  const fallbackRows = appSettings
    .filter((s) => s.deleted_at === null && s.key === 'payment_allocation_opening')
    .sort(byNewest);
  if (fallbackRows.length === 0) return 'last';
  return fallbackRows[0].value === 'first' ? 'first' : 'last';
}

export function formatDataHealthSummary(res: DataHealthResult): {
  tone: 'green' | 'red';
  headline: string;
} {
  if (res.ok && res.issues.length === 0) {
    return {
      tone: 'green',
      headline: `All checks passed (${res.checked.parties} parties, ${res.checked.bills} bills, ${res.checked.payments} payments)`,
    };
  }
  return {
    tone: res.ok ? 'green' : 'red',
    headline: `Health check: ${res.issues.length} issue${res.issues.length === 1 ? '' : 's'}`,
  };
}

export function runDataHealthCheck(input: DataHealthInput): DataHealthResult {
  const issues: DataHealthIssue[] = [];
  const policy = resolveOpeningPolicy(input.appSettings);

  const activeCustomers = input.customers.filter((c) => c.deleted_at == null);
  const activeSuppliers = input.suppliers.filter((s) => s.deleted_at == null);
  const custIds = new Set(activeCustomers.map((c) => c.id));
  const supIds = new Set(activeSuppliers.map((s) => s.id));

  // HC5: duplicate active app_settings (business_id, key)
  const settingsByBizKey = new Map<string, number>();
  for (const s of input.appSettings) {
    if (s.deleted_at !== null) continue;
    const k = `${s.business_id ?? ''}\0${s.key}`;
    settingsByBizKey.set(k, (settingsByBizKey.get(k) ?? 0) + 1);
  }
  for (const [k, count] of settingsByBizKey.entries()) {
    if (count > 1) {
      const keyName = k.split('\0')[1] ?? k;
      issues.push({
        code: 'duplicate_setting_key',
        severity: 'warning',
        ref: keyName,
        detail: `${count} active rows for setting "${keyName}"`,
      });
    }
  }

  // HC2 (opening_balance)
  for (const c of activeCustomers) {
    if (!Number.isInteger(c.opening_balance)) {
      issues.push({
        code: 'initial_paid_out_of_range',
        severity: 'error',
        ref: `customer:${c.id}`,
        detail: `Non-integer opening_balance: ${String(c.opening_balance)}`,
      });
    }
  }
  for (const s of activeSuppliers) {
    if (!Number.isInteger(s.opening_balance)) {
      issues.push({
        code: 'initial_paid_out_of_range',
        severity: 'error',
        ref: `supplier:${s.id}`,
        detail: `Non-integer opening_balance: ${String(s.opening_balance)}`,
      });
    }
  }

  // Payments check (HC2, HC7) & index by party
  const livePayments = input.payments.filter((p) => p.deleted_at === null);
  const custPayTotal = new Map<string, number>();
  const supPayTotal = new Map<string, number>();
  const invalidPayParty = new Set<string>();

  for (const pm of livePayments) {
    if (pm.amount < 0) {
      issues.push({
        code: 'negative_payment',
        severity: 'error',
        ref: `payment:${pm.id}`,
        detail: `Negative payment amount ${pm.amount}`,
      });
      invalidPayParty.add(`${pm.party_type}:${pm.party_id}`);
      continue;
    }
    if (!Number.isInteger(pm.amount)) {
      issues.push({
        code: 'initial_paid_out_of_range',
        severity: 'error',
        ref: `payment:${pm.id}`,
        detail: `Non-integer payment amount ${String(pm.amount)}`,
      });
      invalidPayParty.add(`${pm.party_type}:${pm.party_id}`);
      continue;
    }
    if (pm.party_type === 'customer') {
      custPayTotal.set(pm.party_id, (custPayTotal.get(pm.party_id) ?? 0) + pm.amount);
    } else {
      supPayTotal.set(pm.party_id, (supPayTotal.get(pm.party_id) ?? 0) + pm.amount);
    }
  }

  const checkBills = (
    kind: 'customer' | 'supplier',
    bills: DataHealthBill[],
    partyIds: Set<string>,
  ) => {
    const seenBillNo = new Map<string, number>();
    const liveByParty = new Map<string, DataHealthBill[]>();
    const invalidBillParty = new Set<string>();

    for (const b of bills) {
      // HC1: missing_initial_paid (live or deleted)
      if (b.initial_paid === undefined || b.initial_paid === null) {
        issues.push({
          code: 'missing_initial_paid',
          severity: 'error',
          ref: b.bill_no || b.id,
          detail: 'initial_paid is missing',
        });
        const pid = kind === 'customer' ? b.customer_id : b.supplier_id;
        if (pid) invalidBillParty.add(`${kind}:${pid}`);
      } else if (
        !Number.isInteger(b.total_amount) ||
        !Number.isInteger(b.initial_paid) ||
        b.total_amount < 0 ||
        b.initial_paid < 0 ||
        b.initial_paid > b.total_amount
      ) {
        issues.push({
          code: 'initial_paid_out_of_range',
          severity: 'error',
          ref: b.bill_no || b.id,
          detail: `Invalid amounts (total=${String(b.total_amount)}, initial_paid=${String(b.initial_paid)})`,
        });
        const pid = kind === 'customer' ? b.customer_id : b.supplier_id;
        if (pid) invalidBillParty.add(`${kind}:${pid}`);
      } else if (!Number.isInteger(b.total_amount)) {
        issues.push({
          code: 'initial_paid_out_of_range',
          severity: 'error',
          ref: b.bill_no || b.id,
          detail: `Non-integer total_amount ${String(b.total_amount)}`,
        });
      }

      if (b.deleted_at !== null) continue;

      // HC4: duplicate_bill_no on live bills
      if (b.bill_no) {
        seenBillNo.set(b.bill_no, (seenBillNo.get(b.bill_no) ?? 0) + 1);
      }

      const pid = kind === 'customer' ? b.customer_id : b.supplier_id;
      if (pid != null && !partyIds.has(pid)) {
        issues.push({
          code: 'orphan_bill',
          severity: 'error',
          ref: b.bill_no || b.id,
          detail: `${kind} "${pid}" not found`,
        });
        continue;
      }

      if (pid != null) {
        const list = liveByParty.get(pid);
        if (list) list.push(b);
        else liveByParty.set(pid, [b]);
      }
    }

    for (const [billNo, count] of seenBillNo.entries()) {
      if (count > 1) {
        issues.push({
          code: 'duplicate_bill_no',
          severity: 'error',
          ref: billNo,
          detail: `${count} live ${kind === 'customer' ? 'sales' : 'purchases'} share bill_no ${billNo}`,
        });
      }
    }

    return { liveByParty, invalidBillParty };
  };

  const salesChecked = checkBills('customer', input.sales, custIds);
  const purChecked = checkBills('supplier', input.purchases, supIds);

  const checkParties = (
    kind: 'customer' | 'supplier',
    parties: DataHealthParty[],
    liveByParty: Map<string, DataHealthBill[]>,
    invalidBillParty: Set<string>,
    payTotalMap: Map<string, number>,
  ) => {
    for (const party of parties) {
      const pKey = `${kind}:${party.id}`;
      if (
        !Number.isInteger(party.opening_balance) ||
        invalidBillParty.has(pKey) ||
        invalidPayParty.has(pKey)
      ) {
        continue;
      }

      const bills = liveByParty.get(party.id) ?? [];
      bills.sort(
        (a, b) =>
          cmpStr(a.bill_date, b.bill_date) ||
          cmpStr(a.created_at, b.created_at) ||
          cmpStr(a.id, b.id),
      );

      const paymentsSum = payTotalMap.get(party.id) ?? 0;
      let pool = paymentsSum + (party.opening_balance < 0 ? -party.opening_balance : 0);
      let openingDebtLeft = party.opening_balance > 0 ? party.opening_balance : 0;

      if (policy === 'first' && openingDebtLeft > 0) {
        const settleOpening = Math.min(openingDebtLeft, pool);
        openingDebtLeft -= settleOpening;
        pool -= settleOpening;
      }

      let sumDerivedBalances = 0;
      let sumTotals = 0;
      let sumInitialPaid = 0;

      for (const b of bills) {
        const ip = b.initial_paid as number;
        const due = b.total_amount - ip;
        const alloc = Math.min(due, pool);
        pool -= alloc;
        const paid = ip + alloc;
        const balance = b.total_amount - paid;
        const status = balance === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

        sumTotals += b.total_amount;
        sumInitialPaid += ip;
        sumDerivedBalances += balance;

        if (b.paid_amount !== paid || b.balance_amount !== balance || b.status !== status) {
          issues.push({
            code: 'stale_bill_cache',
            severity: 'warning',
            ref: b.bill_no || b.id,
            detail: `Stored (${b.paid_amount}/${b.balance_amount}/${b.status}) != derived (${paid}/${balance}/${status})`,
          });
        }
      }

      if (policy === 'last' && openingDebtLeft > 0) {
        const settleOpening = Math.min(openingDebtLeft, pool);
        openingDebtLeft -= settleOpening;
        pool -= settleOpening;
      }

      const advanceLeft = pool;
      const formulaBalance = party.opening_balance + sumTotals - sumInitialPaid - paymentsSum;
      const allocatedBalance = sumDerivedBalances + openingDebtLeft - advanceLeft;
      if (formulaBalance !== allocatedBalance) {
        issues.push({
          code: 'party_total_identity',
          severity: 'error',
          ref: pKey,
          detail: `Identity mismatch: formula ${formulaBalance} != allocated ${allocatedBalance}`,
        });
      }
    }
  };

  checkParties('customer', activeCustomers, salesChecked.liveByParty, salesChecked.invalidBillParty, custPayTotal);
  checkParties('supplier', activeSuppliers, purChecked.liveByParty, purChecked.invalidBillParty, supPayTotal);

  const ok = issues.every((i) => i.severity !== 'error');
  return {
    ok,
    issues,
    checked: {
      parties: activeCustomers.length + activeSuppliers.length,
      bills: input.sales.length + input.purchases.length,
      payments: livePayments.length,
    },
  };
}
