import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { dashboardService } from '@/services/apiServices';
import { useAppSelector } from '@/hooks/useAuth';
import { formatCurrency, formatKwh } from '@/lib/formatters';
import { exportToCsv, exportToExcel, exportToPrintablePdf } from '@/utils/export';
import { PageHeader } from '@/components/common/CommonBlocks';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { EnergyTimeChart, RevenueBarChart } from '@/components/charts/Charts';

export function AnalyticsPage() {
  const currency = useAppSelector((s) => s.ui.currency);
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');

  const { data } = useQuery({
    queryKey: ['analytics', period],
    queryFn: () =>
      dashboardService.getAnalytics({
        period,
        days: period === 'yearly' ? 365 : period === 'monthly' ? 180 : 30,
      }),
  });

  const timeSeries = data?.timeSeries || [];
  const locationStats = data?.locationUtilization || [];
  const fleetStats = data?.fleetAnalytics || [];
  const topDrivers = data?.topDrivers || [];

  const handleExportCsv = () => exportToCsv(`voltcharge-analytics-${period}`, timeSeries);
  const handleExportExcel = () => exportToExcel(`voltcharge-analytics-${period}`, timeSeries);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics & Executive Reports"
        description="Energy delivery, revenue trends, station utilization, fleet analytics, and driver reports."
        actions={
          <div className="flex flex-wrap items-center gap-2 no-print">
            <Select
              value={period}
              onChange={(e) => setPeriod(e.target.value as any)}
              className="w-36"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </Select>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportExcel}>
              <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
            </Button>
            <Button variant="outline" size="sm" onClick={exportToPrintablePdf}>
              <Printer className="h-3.5 w-3.5" /> PDF
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Energy Consumption ({period})</CardTitle>
          </CardHeader>
          <CardContent>
            <EnergyTimeChart data={timeSeries} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Revenue Report ({currency})</CardTitle>
          </CardHeader>
          <CardContent>
            <RevenueBarChart data={timeSeries} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Location Utilization</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {locationStats.map((loc: any, i: number) => (
              <div key={i} className="flex items-center justify-between px-5 py-3 text-xs">
                <div>
                  <p className="font-medium">{loc.locationName}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {loc.city} &bull; {loc.sessions} sessions
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-semibold">{formatCurrency(loc.revenue, currency)}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">{formatKwh(loc.energyKwh)}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Fleet-Wise Analytics</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {fleetStats.map((fl: any, i: number) => (
              <div key={i} className="flex items-center justify-between px-5 py-3 text-xs">
                <div>
                  <p className="font-medium">{fl.fleetName}</p>
                  <p className="font-mono text-[11px] text-[var(--text-muted)]">
                    {fl.code} &bull; {fl.sessions} sessions
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-semibold">{formatKwh(fl.energyKwh)}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {formatCurrency(fl.revenue, currency)}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top Drivers by Energy</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {topDrivers.map((d: any, i: number) => (
              <div key={i} className="flex items-center justify-between px-5 py-3 text-xs">
                <div>
                  <p className="font-medium">{d.driverName}</p>
                  <p className="font-mono text-[11px] text-[var(--text-muted)]">
                    {d.driverCode} &bull; {d.sessions} sessions
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-semibold">{formatKwh(d.energyKwh)}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {formatCurrency(d.spent, currency)}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
