import { useEffect } from "react";
import { ResetPasswordScreen } from '../screens/ResetPasswordScreen';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

// Auth screens
import { S04_SplashScreen } from "../screens/S04_SplashScreen";
import { S05_LoginScreen } from "../screens/S05_LoginScreen";
import { S06_LoginErrorScreen } from "../screens/S06_LoginErrorScreen";
import { S07_PasswordRecoveryScreen } from "../screens/S07_PasswordRecoveryScreen";
import { S08_RecoverySentScreen } from "../screens/S08_RecoverySentScreen";

// Main screens
import { S09_DashboardScreen } from "../screens/S09_DashboardScreen";

// Sales
import { S10_SalesListScreen } from "../screens/S10_SalesListScreen";
import { S11_NewSaleScreen } from "../screens/S11_NewSaleScreen";
import { S12_SaleBillDetailScreen } from "../screens/S12_SaleBillDetailScreen";

// Estimates
import { EstimatesListScreen } from "../screens/EstimatesListScreen";
import { NewEstimateScreen } from "../screens/NewEstimateScreen";
import { EstimateDetailScreen } from "../screens/EstimateDetailScreen";

// Purchases
import { S13_PurchasesListScreen } from "../screens/S13_PurchasesListScreen";
import { S14_NewPurchaseScreen } from "../screens/S14_NewPurchaseScreen";
import { S15_PurchaseBillDetailScreen } from "../screens/S15_PurchaseBillDetailScreen";

// Stock
import { S16_StockManagementScreen } from "../screens/S16_StockManagementScreen";
import { S17_ItemStockHistoryScreen } from "../screens/S17_ItemStockHistoryScreen";
import { S18_AddItemStockEntryScreen } from "../screens/S18_AddItemStockEntryScreen";

// Customers
import { S19_CustomerListScreen } from "../screens/S19_CustomerListScreen";
import { S20_AddCustomerScreen } from "../screens/S20_AddCustomerScreen";
import { S21_EditCustomerScreen } from "../screens/S21_EditCustomerScreen";
import { S22_CustomerProfileScreen } from "../screens/S22_CustomerProfileScreen";
import { S23_ReceivePaymentScreen } from "../screens/S23_ReceivePaymentScreen";

// Suppliers
import { S24_SupplierListScreen } from "../screens/S24_SupplierListScreen";
import { S25_AddSupplierScreen } from "../screens/S25_AddSupplierScreen";
import { S26_EditSupplierScreen } from "../screens/S26_EditSupplierScreen";
import { S27_SupplierProfileScreen } from "../screens/S27_SupplierProfileScreen";
import { S28_MakePaymentScreen } from "../screens/S28_MakePaymentScreen";

// Expenses
import { S29_ExpensesListScreen } from "../screens/S29_ExpensesListScreen";
import { S30_AddExpenseScreen } from "../screens/S30_AddExpenseScreen";
import { S31_ExpenseDetailScreen } from "../screens/S31_ExpenseDetailScreen";

// Ledger
import { S32_LedgerCustomersScreen } from "../screens/S32_LedgerCustomersScreen";
import { S33_LedgerSuppliersScreen } from "../screens/S33_LedgerSuppliersScreen";

// Reports (S36-S38)
import { S36_ReportsScreen } from "../screens/S36_ReportsScreen";
import { S37_ReportReadyScreen } from "../screens/S37_ReportReadyScreen";
import { S38_MonthEndSummaryScreen } from "../screens/S38_MonthEndSummaryScreen";

// Search (S39)
import { S39_SearchScreen } from "../screens/S39_SearchScreen";

// Settings (S41-S42)
import { S41_SettingsScreen } from "../screens/S41_SettingsScreen";
import { S42_ChangePasswordScreen } from "../screens/S42_ChangePasswordScreen";

// Legacy Settings (kept for backward compat — alias to S41)
// SettingsScreen is no longer mounted but kept as a file reference

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        {/* Root redirect */}
        <Route path="/" element={<Navigate to="/splash" replace />} />

        {/* Auth */}
        <Route path="/splash" element={<S04_SplashScreen />} />
        <Route path="/login" element={<S05_LoginScreen />} />
        <Route path="/login-error" element={<S06_LoginErrorScreen />} />
        <Route
          path="/forgot-password"
          element={<S07_PasswordRecoveryScreen />}
        />
        <Route path="/recovery-sent" element={<S08_RecoverySentScreen />} />
        <Route path="/reset-password" element={<ResetPasswordScreen />} />

        {/* Dashboard */}
        <Route path="/dashboard" element={<S09_DashboardScreen />} />

        {/* Sales — specific paths BEFORE parameterised paths */}
        <Route path="/sales" element={<S10_SalesListScreen />} />
        <Route path="/sales/new" element={<S11_NewSaleScreen />} />
        <Route path="/sales/:id/edit" element={<S11_NewSaleScreen />} />
        <Route path="/sales/:id" element={<S12_SaleBillDetailScreen />} />

        {/* Estimates */}
        <Route path="/estimates" element={<EstimatesListScreen />} />
        <Route path="/estimates/new" element={<S11_NewSaleScreen fixedMode="estimate" />} />
        <Route path="/estimates/:id/edit" element={<NewEstimateScreen />} />
        <Route path="/estimates/:id" element={<EstimateDetailScreen />} />

        {/* Purchases — /new before /:id */}
        <Route path="/purchases" element={<S13_PurchasesListScreen />} />
        <Route path="/purchases/new" element={<S14_NewPurchaseScreen />} />
        <Route path="/purchases/:id/edit" element={<S14_NewPurchaseScreen />} />
        <Route
          path="/purchases/:id"
          element={<S15_PurchaseBillDetailScreen />}
        />

        {/* Stock — /entry before /:id */}
        <Route path="/stock" element={<S16_StockManagementScreen />} />
        <Route path="/stock/entry" element={<S18_AddItemStockEntryScreen />} />
        <Route path="/stock/:id" element={<S17_ItemStockHistoryScreen />} />

        {/* Customers — /new before /:id nested routes */}
        <Route path="/customers" element={<S19_CustomerListScreen />} />
        <Route path="/customers/new" element={<S20_AddCustomerScreen />} />
        <Route
          path="/customers/:id/edit"
          element={<S21_EditCustomerScreen />}
        />
        <Route
          path="/customers/:id/receive-payment"
          element={<S23_ReceivePaymentScreen />}
        />
        <Route path="/customers/:id" element={<S22_CustomerProfileScreen />} />

        {/* Suppliers — /new before /:id nested routes */}
        <Route path="/suppliers" element={<S24_SupplierListScreen />} />
        <Route path="/suppliers/new" element={<S25_AddSupplierScreen />} />
        <Route
          path="/suppliers/:id/edit"
          element={<S26_EditSupplierScreen />}
        />
        <Route
          path="/suppliers/:id/make-payment"
          element={<S28_MakePaymentScreen />}
        />
        <Route path="/suppliers/:id" element={<S27_SupplierProfileScreen />} />

        {/* Expenses — /new before /:id */}
        <Route path="/expenses" element={<S29_ExpensesListScreen />} />
        <Route path="/expenses/new" element={<S30_AddExpenseScreen />} />
        <Route path="/expenses/:id" element={<S31_ExpenseDetailScreen />} />

        {/* Ledger — /suppliers before generic */}
        <Route path="/ledger" element={<S32_LedgerCustomersScreen />} />
        <Route
          path="/ledger/suppliers"
          element={<S33_LedgerSuppliersScreen />}
        />

        {/* Reports */}
        <Route path="/reports" element={<S36_ReportsScreen />} />
        <Route path="/reports/ready" element={<S37_ReportReadyScreen />} />
        <Route path="/reports/month-end" element={<S38_MonthEndSummaryScreen />} />

        {/* Search */}
        <Route path="/search" element={<S39_SearchScreen />} />

        {/* Settings — S41 replaces old SettingsScreen; /settings still works */}
        <Route path="/settings" element={<S41_SettingsScreen />} />
        <Route path="/settings/change-password" element={<S42_ChangePasswordScreen />} />

        {/* Catch-all */}
        <Route path="*" element={<Navigate to="/splash" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
