import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { ProtectedRoute } from './ProtectedRoute';
import { LoginPage } from '@/features/authentication/LoginPage';
import { RegisterPage } from '@/features/authentication/RegisterPage';
import { OverviewPage } from '@/features/dashboard/OverviewPage';
import { LocationsPage } from '@/features/locations/LocationsPage';
import { NetworkMapPage } from '@/features/map/NetworkMapPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { StationsPage } from '@/features/stations/StationsPage';
import { TariffsPage } from '@/features/tariffs/TariffsPage';
import { TimeOfUsePage } from '@/features/tariffs/TimeOfUsePage';
import { TariffAssignmentsPage } from '@/features/tariffs/TariffAssignmentsPage';
import { PromotionsPage } from '@/features/tariffs/PromotionsPage';
import { PricingSimulatorPage } from '@/features/tariffs/PricingSimulatorPage';
import { TaxConfigurationPage } from '@/features/tariffs/TaxConfigurationPage';
import { TariffHistoryPage } from '@/features/tariffs/TariffHistoryPage';
import { SessionsPage } from '@/features/sessions/SessionsPage';
import { ReservationsPage } from '@/features/reservations/ReservationsPage';
import { DriversPage } from '@/features/drivers/DriversPage';
import { FleetsPage } from '@/features/fleets/FleetsPage';
import { TransactionsPage } from '@/features/transactions/TransactionsPage';
import { MaintenancePage } from '@/features/maintenance/MaintenancePage';
import { AnalyticsPage } from '@/features/analytics/AnalyticsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route
            path="dashboard"
            element={
              <ProtectedRoute permission="dashboard:view">
                <OverviewPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="map"
            element={
              <ProtectedRoute permission="locations:view">
                <NetworkMapPage />
              </ProtectedRoute>
            }
          />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route
            path="locations"
            element={
              <ProtectedRoute permission="locations:view">
                <LocationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="stations"
            element={
              <ProtectedRoute permission="chargers:view">
                <StationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="tariffs"
            element={
              <ProtectedRoute permission="tariffs:view">
                <TariffsPage />
              </ProtectedRoute>
            }
          />
          <Route path="tariffs/time-of-use" element={<ProtectedRoute permission="tariffs:view"><TimeOfUsePage /></ProtectedRoute>} />
          <Route path="tariff-assignments" element={<ProtectedRoute permission="tariffs:view"><TariffAssignmentsPage /></ProtectedRoute>} />
          <Route path="promotions" element={<ProtectedRoute permission="tariffs:view"><PromotionsPage /></ProtectedRoute>} />
          <Route path="pricing-simulator" element={<ProtectedRoute permission="tariffs:view"><PricingSimulatorPage /></ProtectedRoute>} />
          <Route path="tax-configurations" element={<ProtectedRoute permission="tariffs:view"><TaxConfigurationPage /></ProtectedRoute>} />
          <Route path="tariff-history" element={<ProtectedRoute permission="tariffs:view"><TariffHistoryPage /></ProtectedRoute>} />
          <Route
            path="sessions"
            element={
              <ProtectedRoute permission="sessions:view">
                <SessionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="reservations"
            element={
              <ProtectedRoute permission="reservations:view">
                <ReservationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="drivers"
            element={
              <ProtectedRoute permission="drivers:view">
                <DriversPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="fleets"
            element={
              <ProtectedRoute permission="fleets:view">
                <FleetsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="transactions"
            element={
              <ProtectedRoute permission="transactions:view">
                <TransactionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="maintenance"
            element={
              <ProtectedRoute permission="maintenance:view">
                <MaintenancePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="analytics"
            element={
              <ProtectedRoute permission="analytics:view">
                <AnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="settings"
            element={
              <ProtectedRoute permission="settings:view">
                <SettingsPage />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
