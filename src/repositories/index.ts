import { DexieCustomerRepo } from './dexie/customerRepo';
import { DexieDailyRateRepo } from './dexie/dailyRateRepo';
import { DexieDashboardRepo } from './dexie/dashboardRepo';
import { DexieEstimateRepo } from './dexie/estimateRepo';
import { DexieExpenseRepo } from './dexie/expenseRepo';
import { DexiePaymentRepo } from './dexie/paymentRepo';
import { DexieProductRepo } from './dexie/productRepo';
import { DexiePurchaseRepo } from './dexie/purchaseRepo';
import { DexieSaleRepo } from './dexie/saleRepo';
import { DexieSettingsRepo } from './dexie/settingsRepo';
import { DexieSupplierRepo } from './dexie/supplierRepo';
import type {
  ICustomerRepo,
  IDailyRateRepo,
  IDashboardRepo,
  IEstimateRepo,
  IExpenseRepo,
  IPaymentRepo,
  IProductRepo,
  IPurchaseRepo,
  ISaleRepo,
  ISettingsRepo,
  ISupplierRepo,
} from './interfaces';

export const productRepo: IProductRepo = new DexieProductRepo();
export const customerRepo: ICustomerRepo = new DexieCustomerRepo();
export const supplierRepo: ISupplierRepo = new DexieSupplierRepo();
export const saleRepo: ISaleRepo = new DexieSaleRepo();
export const purchaseRepo: IPurchaseRepo = new DexiePurchaseRepo();
export const estimateRepo: IEstimateRepo = new DexieEstimateRepo();
export const paymentRepo: IPaymentRepo = new DexiePaymentRepo();
export const expenseRepo: IExpenseRepo = new DexieExpenseRepo();
export const dashboardRepo: IDashboardRepo = new DexieDashboardRepo();
export const dailyRateRepo: IDailyRateRepo = new DexieDailyRateRepo();
export const settingsRepo: ISettingsRepo = new DexieSettingsRepo();
