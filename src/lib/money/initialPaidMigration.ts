export interface MigrationPartyInput {
  id: string;
  opening_balance: number;
}

export interface MigrationSaleInput {
  id: string;
  customer_id: string | null;
  bill_no: string;
  bill_date: string;
  created_at: string;
  total_amount: number;
  paid_amount: number;
  initial_paid?: number | null;
  deleted_at: string | null;
}

export interface MigrationPurchaseInput {
  id: string;
  supplier_id: string | null;
  bill_no: string;
  bill_date: string;
  created_at: string;
  total_amount: number;
  paid_amount: number;
  initial_paid?: number | null;
  deleted_at: string | null;
}

export interface MigrationPaymentInput {
  id: string;
  party_type: 'customer' | 'supplier';
  party_id: string;
  payment_date: string;
  created_at: string;
  amount: number;
  deleted_at: string | null;
}

export interface MigrationPlanInput {
  customers: MigrationPartyInput[];
  suppliers: MigrationPartyInput[];
  sales: MigrationSaleInput[];
  purchases: MigrationPurchaseInput[];
  payments: MigrationPaymentInput[];
}

export interface MigrationBillUpdate {
  table: 'sales' | 'purchases';
  id: string;
  initial_paid: number;
}

export interface MigrationOrphanItem {
  table: 'sales' | 'purchases';
  id: string;
  bill_no: string;
  reason: 'party_not_found';
}

export interface MigrationSkippedItem {
  table: 'sales' | 'purchases';
  id: string;
  bill_no: string;
  reason: 'invalid_amounts';
}

export interface MigrationPartyReport {
  type: 'customer' | 'supplier';
  id: string;
  label: string;
  status: 'migrated' | 'already_migrated' | 'needs_review';
  reasons: string[];
  balancesValid: boolean;
  oldBalance: number;
  newBalance: number;
  difference: number;
  allocatedTotal: number;
  initialPaidTotal: number;
  billedTotal: number;
  paymentsTotal: number;
  billsLive: number;
  billsDeleted: number;
  billsChanged: string[];
}

export interface MigrationPlanOutput {
  updates: MigrationBillUpdate[];
  parties: MigrationPartyReport[];
  orphans: MigrationOrphanItem[];
  skipped: MigrationSkippedItem[];
  summary: {
    totalParties: number;
    migrated: number;
    already_migrated: number;
    needs_review: number;
    plannedUpdates: number;
    orphans: number;
    skipped: number;
  };
}

interface NormalizedBill {
  id: string;
  partyId: string | null;
  bill_no: string;
  bill_date: string;
  created_at: string;
  total_amount: number;
  paid_amount: number;
  initial_paid?: number | null;
  deleted_at: string | null;
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareBillsAsc(a: NormalizedBill, b: NormalizedBill): number {
  return (
    cmpStr(a.bill_date, b.bill_date) ||
    cmpStr(a.created_at, b.created_at) ||
    cmpStr(a.id, b.id)
  );
}

function isNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function hasInitialPaid(b: { initial_paid?: number | null }): boolean {
  return b.initial_paid !== undefined && b.initial_paid !== null;
}

export function planInitialPaidMigration(input: MigrationPlanInput): MigrationPlanOutput {
  const updates: MigrationBillUpdate[] = [];
  const parties: MigrationPartyReport[] = [];
  const orphans: MigrationOrphanItem[] = [];
  const skipped: MigrationSkippedItem[] = [];

  const planPartyGroup = (
    type: 'customer' | 'supplier',
    table: 'sales' | 'purchases',
    partyList: MigrationPartyInput[],
    rawBills: NormalizedBill[],
  ) => {
    const partyIds = new Set(partyList.map((p) => p.id));
    const billsByParty = new Map<string, NormalizedBill[]>();
    const walkInBills: NormalizedBill[] = [];

    for (const b of rawBills) {
      if (b.partyId === null) {
        walkInBills.push(b);
        continue;
      }
      if (!partyIds.has(b.partyId)) {
        orphans.push({ table, id: b.id, bill_no: b.bill_no, reason: 'party_not_found' });
        continue;
      }
      const list = billsByParty.get(b.partyId);
      if (list) list.push(b);
      else billsByParty.set(b.partyId, [b]);
    }

    const billedByParty = new Map<string, number>();
    for (const p of partyList) {
      const pBills = billsByParty.get(p.id) ?? [];
      const liveSum = pBills
        .filter((b) => b.deleted_at === null)
        .reduce((s, b) => s + (typeof b.total_amount === 'number' && Number.isFinite(b.total_amount) ? b.total_amount : 0), 0);
      billedByParty.set(p.id, liveSum);
    }

    const sortedParties = [...partyList].sort(
      (a, b) => (billedByParty.get(b.id) ?? 0) - (billedByParty.get(a.id) ?? 0) || cmpStr(a.id, b.id),
    );

    const prefix = type === 'customer' ? 'C' : 'S';

    sortedParties.forEach((party, idx) => {
      const label = `${prefix}${idx + 1}`;
      const pBills = billsByParty.get(party.id) ?? [];
      const liveBills = pBills.filter((b) => b.deleted_at === null).sort(compareBillsAsc);
      const deletedBills = pBills.filter((b) => b.deleted_at !== null);

      const partyPayments = input.payments.filter(
        (pm) => pm.party_type === type && pm.party_id === party.id,
      );
      const livePayments = partyPayments.filter((pm) => pm.deleted_at === null);
      const deletedPayments = partyPayments.filter((pm) => pm.deleted_at !== null);

      const reasons: string[] = [];
      if (deletedPayments.length > 0) {
        reasons.push('deleted_payments');
      }

      const definedCount = liveBills.filter((b) => hasInitialPaid(b)).length;
      if (definedCount > 0 && definedCount < liveBills.length) {
        reasons.push('mixed_state');
      }

      const hasInvalidOpening = typeof party.opening_balance !== 'number' || !Number.isInteger(party.opening_balance);
      if (hasInvalidOpening) {
        reasons.push('invalid_opening_balance');
      }

      const hasInvalidBill = liveBills.some(
        (b) =>
          !isNonNegInt(b.total_amount) ||
          !isNonNegInt(b.paid_amount) ||
          b.paid_amount > b.total_amount ||
          (hasInitialPaid(b) && (!isNonNegInt(b.initial_paid) || b.initial_paid > b.total_amount)),
      );
      if (hasInvalidBill) {
        reasons.push('invalid_amounts');
      }

      const hasInvalidPayment = livePayments.some((pm) => !isNonNegInt(pm.amount));
      if (hasInvalidPayment) {
        reasons.push('payment_invalid');
      }

      const candidateUpdates: Array<{ id: string; initial_paid: number; bill_no: string }> = [];

      const balancesValid = !hasInvalidOpening && !hasInvalidBill && !hasInvalidPayment;
      let billedTotal = 0;
      let paymentsTotal = 0;
      let oldBalance = 0;
      let newBalance = 0;
      let difference = 0;
      let allocatedTotal = 0;
      let initialPaidTotal = 0;

      if (balancesValid) {
        billedTotal = liveBills.reduce((s, b) => s + b.total_amount, 0);
        const livePaidAmountTotal = liveBills.reduce((s, b) => s + b.paid_amount, 0);
        paymentsTotal = livePayments.reduce((s, pm) => s + pm.amount, 0);

        oldBalance =
          type === 'customer'
            ? party.opening_balance + billedTotal - Math.max(livePaidAmountTotal, paymentsTotal)
            : party.opening_balance + billedTotal - livePaidAmountTotal - paymentsTotal;

        let pool = paymentsTotal;
        for (const b of liveBills) {
          if (hasInitialPaid(b)) {
            initialPaidTotal += b.initial_paid as number;
          } else {
            const alloc = Math.min(b.paid_amount, pool);
            const ip = b.paid_amount - alloc;
            pool -= alloc;
            allocatedTotal += alloc;
            initialPaidTotal += ip;
            candidateUpdates.push({ id: b.id, initial_paid: ip, bill_no: b.bill_no });
          }
        }

        newBalance = party.opening_balance + billedTotal - initialPaidTotal - paymentsTotal;
        difference = newBalance - oldBalance;

        if (reasons.length === 0 && definedCount < liveBills.length) {
          const verified =
            type === 'customer'
              ? newBalance === oldBalance
              : newBalance - oldBalance === allocatedTotal;
          if (!verified) {
            reasons.push('verification_failed');
          }
        }
      }

      for (const b of deletedBills) {
        if (!hasInitialPaid(b)) {
          if (isNonNegInt(b.paid_amount) && isNonNegInt(b.total_amount) && b.paid_amount <= b.total_amount) {
            candidateUpdates.push({ id: b.id, initial_paid: b.paid_amount, bill_no: b.bill_no });
          } else {
            skipped.push({ table, id: b.id, bill_no: b.bill_no, reason: 'invalid_amounts' });
          }
        }
      }

      let status: MigrationPartyReport['status'];
      const billsChanged: string[] = [];
      if (reasons.length > 0) {
        status = 'needs_review';
      } else if (candidateUpdates.length === 0) {
        status = 'already_migrated';
      } else {
        status = 'migrated';
        for (const u of candidateUpdates) {
          updates.push({ table, id: u.id, initial_paid: u.initial_paid });
          billsChanged.push(u.bill_no);
        }
      }

      parties.push({
        type,
        id: party.id,
        label,
        status,
        reasons,
        balancesValid,
        oldBalance,
        newBalance,
        difference,
        allocatedTotal,
        initialPaidTotal,
        billedTotal,
        paymentsTotal,
        billsLive: liveBills.length,
        billsDeleted: deletedBills.length,
        billsChanged,
      });
    });

    for (const b of walkInBills) {
      if (!hasInitialPaid(b)) {
        if (isNonNegInt(b.paid_amount) && isNonNegInt(b.total_amount) && b.paid_amount <= b.total_amount) {
          updates.push({ table, id: b.id, initial_paid: b.paid_amount });
        } else {
          skipped.push({ table, id: b.id, bill_no: b.bill_no, reason: 'invalid_amounts' });
        }
      }
    }
  };

  planPartyGroup(
    'customer',
    'sales',
    input.customers,
    input.sales.map((s) => ({ ...s, partyId: s.customer_id })),
  );
  planPartyGroup(
    'supplier',
    'purchases',
    input.suppliers,
    input.purchases.map((p) => ({ ...p, partyId: p.supplier_id })),
  );

  return {
    updates,
    parties,
    orphans,
    skipped,
    summary: {
      totalParties: parties.length,
      migrated: parties.filter((p) => p.status === 'migrated').length,
      already_migrated: parties.filter((p) => p.status === 'already_migrated').length,
      needs_review: parties.filter((p) => p.status === 'needs_review').length,
      plannedUpdates: updates.length,
      orphans: orphans.length,
      skipped: skipped.length,
    },
  };
}
