import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Printer, RotateCcw, Search, Wallet as WalletIcon } from 'lucide-react';
import { billingService } from '@/services/apiServices';
import { useAppSelector, useAuth } from '@/hooks/useAuth';
import { usePagination } from '@/hooks/usePagination';
import { useDebounce } from '@/hooks/useDebounce';
import { useSearchParamState } from '@/hooks/useSearchParamState';
import { formatCurrency, formatUtcDate } from '@/lib/formatters';
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from '@/components/common/CommonBlocks';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { loadRazorpayCheckout, type RazorpayPaymentResponse } from '@/lib/razorpay';

export function TransactionsPage() {
  const { can } = useAuth();
  const timezone = useAppSelector((s) => s.ui.timezone);
  const currency = useAppSelector((s) => s.ui.currency);
  const queryClient = useQueryClient();
  const { page, limit, setPage, resetPage } = usePagination(10);

  const [tab, setTab] = useState<'transactions' | 'invoices' | 'wallets'>('transactions');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useSearchParamState();
  const debouncedSearch = useDebounce(search);
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [refundReason, setRefundReason] = useState('Customer support adjustment');
  const [invoiceModal, setInvoiceModal] = useState<any>(null);
  const [topUpTarget, setTopUpTarget] = useState<any>(null);
  const [topUpAmount, setTopUpAmount] = useState(1000);
  const [topUpMessage, setTopUpMessage] = useState('');
  const [checkoutActive, setCheckoutActive] = useState(false);
  const [verifyingTopUp, setVerifyingTopUp] = useState(false);

  const txQuery = useQuery({
    queryKey: ['transactions', page, limit, statusFilter, debouncedSearch],
    queryFn: () =>
      billingService.listTransactions({
        page,
        limit,
        status: statusFilter || undefined,
        search: debouncedSearch || undefined,
      }),
    enabled: tab === 'transactions',
  });

  const invQuery = useQuery({
    queryKey: ['invoices', page, limit],
    queryFn: () => billingService.listInvoices({ page, limit }),
    enabled: tab === 'invoices',
  });

  const walletsQuery = useQuery({
    queryKey: ['wallets'],
    queryFn: billingService.listWallets,
    enabled: tab === 'wallets',
  });

  const refundMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      billingService.refundPayment(id, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      queryClient.invalidateQueries({ queryKey: ['wallets'] });
      setRefundTarget(null);
    },
  });

  const topUpOrderMutation = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount: number }) =>
      billingService.createWalletTopUpOrder(id, { amount }),
  });

  const refreshWalletData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['wallets'] }),
      queryClient.invalidateQueries({ queryKey: ['transactions'] }),
    ]);
    setTopUpTarget(null);
    setTopUpMessage('');
  };

  const waitForWalletTopUp = async (walletId: string, paymentId: string) => {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 2000));
      const status = await billingService.getWalletTopUpStatus(walletId, paymentId);
      if (status.status === 'Captured') {
        await refreshWalletData();
        return;
      }
      if (status.status === 'Failed') {
        throw new Error('Razorpay reports that this payment failed. No funds were added.');
      }
    }
    throw new Error('Payment is still being confirmed. Check your wallet again shortly.');
  };

  const confirmWalletTopUp = async (
    walletId: string,
    paymentId: string,
    response: RazorpayPaymentResponse
  ) => {
    setVerifyingTopUp(true);
    setTopUpMessage('Verifying payment securely…');
    try {
      const result = await billingService.verifyWalletTopUp(walletId, {
        paymentId,
        orderId: response.razorpay_order_id,
        razorpayPaymentId: response.razorpay_payment_id,
        signature: response.razorpay_signature,
      });
      if (result.status === 'Captured') {
        await refreshWalletData();
        return;
      }
      await waitForWalletTopUp(walletId, paymentId);
    } catch (error) {
      setTopUpMessage(
        error instanceof Error ? error.message : 'Could not verify the payment. Check again shortly.'
      );
    } finally {
      setVerifyingTopUp(false);
    }
  };

  const startWalletTopUp = async () => {
    if (!topUpTarget) return;
    const amount = Number(topUpAmount);
    if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
      setTopUpMessage('Enter an amount between ₹1 and ₹1,00,000.');
      return;
    }

    setTopUpMessage('');
    setCheckoutActive(true);
    try {
      const order = await topUpOrderMutation.mutateAsync({ id: topUpTarget._id, amount });
      await loadRazorpayCheckout();
      if (!window.Razorpay) throw new Error('Razorpay Checkout did not initialize.');

      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: order.name,
        description: order.description,
        prefill: order.prefill,
        theme: { color: '#0d9488' },
        handler: (response) => {
          setCheckoutActive(false);
          void confirmWalletTopUp(topUpTarget._id, order.paymentId, response);
        },
        modal: {
          ondismiss: () => {
            setCheckoutActive(false);
            setTopUpMessage('Checkout closed. Wallet funds are added only after Razorpay confirms payment.');
          },
        },
      });
      checkout.on('payment.failed', (response) => {
        setCheckoutActive(false);
        setTopUpMessage(response.error?.description || 'Payment failed. No funds were added.');
      });
      checkout.open();
    } catch (error) {
      setCheckoutActive(false);
      setTopUpMessage(error instanceof Error ? error.message : 'Could not start checkout.');
    }
  };

  const txCols: Column<any>[] = [
    {
      key: 'ref',
      header: 'Transaction Ref',
      sortValue: (t) => t.transactionRef || '',
      render: (t) => (
        <div>
          <p className="font-mono text-xs font-semibold">{t.transactionRef}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{t.type}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: 'Driver / Fleet',
      sortValue: (t) => t.driverId?.name || t.fleetId?.name || '',
      render: (t) => (
        <div className="text-xs">
          <p>{t.driverId?.name || t.fleetId?.name || '—'}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{t.description}</p>
        </div>
      ),
    },
    {
      key: 'method',
      header: 'Method',
      sortValue: (t) => t.paymentMethod || '',
      render: (t) => <span className="text-xs">{t.paymentMethod}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      sortValue: (t) => t.amount,
      render: (t) => (
        <span
          className={`font-mono text-xs font-semibold ${
            t.direction === 'Debit' ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {t.direction === 'Debit' ? '-' : '+'}
          {formatCurrency(t.amount, t.currency || currency)}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Processed At',
      sortValue: (t) => t.processedAt ? new Date(t.processedAt) : null,
      render: (t) => (
        <span className="text-xs text-[var(--text-muted)]">
          {formatUtcDate(t.processedAt, timezone)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (t) => t.status,
      render: (t) => <StatusBadge status={t.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (t) => (
        <div className="flex justify-end gap-1">
          {t.invoiceId?._id && (
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                const inv = await billingService.getInvoice(t.invoiceId._id);
                setInvoiceModal(inv);
              }}
            >
              <FileText className="h-3.5 w-3.5" /> Invoice
            </Button>
          )}
          {t.paymentId?._id &&
            t.paymentId?.status === 'Captured' &&
            can('refunds:manage') && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRefundTarget(t.paymentId)}
              >
                <RotateCcw className="h-3 w-3" /> Refund
              </Button>
            )}
        </div>
      ),
    },
  ];

  const invCols: Column<any>[] = [
    {
      key: 'num',
      header: 'Invoice #',
      sortValue: (i) => i.invoiceNumber || '',
      render: (i) => <span className="font-mono text-xs font-semibold">{i.invoiceNumber}</span>,
    },
    {
      key: 'party',
      header: 'Billed To',
      sortValue: (i) => i.driverId?.name || i.fleetId?.companyName || '',
      render: (i) => <span className="text-xs">{i.driverId?.name || i.fleetId?.companyName || '—'}</span>,
    },
    {
      key: 'tax',
      header: 'Subtotal / Tax',
      sortValue: (i) => i.totalAmount,
      render: (i) => (
        <span className="font-mono text-xs">
          {formatCurrency(i.subtotal, i.currency)} {i.taxInclusive ? 'incl.' : '+'} {formatCurrency(i.taxAmount, i.currency)}
        </span>
      ),
    },
    {
      key: 'total',
      header: 'Total',
      sortValue: (i) => i.totalAmount,
      render: (i) => (
        <span className="font-mono text-xs font-bold">
          {formatCurrency(i.totalAmount, i.currency)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (i) => i.status,
      render: (i) => <StatusBadge status={i.status} />,
    },
    {
      key: 'actions',
      header: 'View',
      align: 'right',
      render: (i) => (
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            const full = await billingService.getInvoice(i._id);
            setInvoiceModal(full);
          }}
        >
          <FileText className="h-3.5 w-3.5" /> View / Print
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing, Transactions & Invoices"
        description="Manage charging payments, refunds, itemized GST/tax invoices, and prepaid wallets."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          {(['transactions', 'invoices', 'wallets'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                resetPage();
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                tab === t
                  ? 'bg-teal-600 text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'transactions' && (
          <div className="flex flex-1 flex-wrap items-end justify-end gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-8 h-4 w-4 text-[var(--text-muted)]" />
              <Input
                label="Search transactions"
                name="transaction-search"
                placeholder="Reference or description"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  resetPage();
                }}
                className="pl-9"
              />
            </div>
            <Select
              label="Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                resetPage();
              }}
              className="w-40"
            >
              <option value="">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
              <option value="Refunded">Refunded</option>
            </Select>
          </div>
        )}
      </div>

      {tab === 'transactions' && (
        <DataTable
          columns={txCols}
          data={txQuery.data?.data || []}
          loading={txQuery.isLoading}
          error={txQuery.isError ? (txQuery.error as Error).message : null}
          onRetry={() => txQuery.refetch()}
          emptyTitle="No transactions found"
          emptyDescription="Transactions matching this status will appear here."
          meta={txQuery.data?.meta}
          onPageChange={setPage}
        />
      )}

      {tab === 'invoices' && (
        <DataTable
          columns={invCols}
          data={invQuery.data?.data || []}
          loading={invQuery.isLoading}
          error={invQuery.isError ? (invQuery.error as Error).message : null}
          onRetry={() => invQuery.refetch()}
          emptyTitle="No invoices found"
          emptyDescription="Invoices will appear here after charging sessions are billed."
          meta={invQuery.data?.meta}
          onPageChange={setPage}
        />
      )}

      {tab === 'wallets' && (
        walletsQuery.isError ? (
          <ErrorState message={(walletsQuery.error as Error).message} onRetry={() => walletsQuery.refetch()} />
        ) : walletsQuery.isLoading ? (
          <TableSkeleton cols={3} />
        ) : walletsQuery.data?.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(walletsQuery.data || []).map((w: any) => (
            <Card key={w._id}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <WalletIcon className="h-4 w-4 text-teal-600" />
                  <CardTitle>{w.driverId?.name || w.fleetId?.name || 'Wallet'}</CardTitle>
                </div>
                <StatusBadge status={w.status} />
              </CardHeader>
              <CardContent className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-[var(--text-muted)]">Available Balance</p>
                  <p className="text-xl font-bold tabular-nums">
                    {formatCurrency(w.balance, w.currency)}
                  </p>
                </div>
                <Button size="sm" onClick={() => setTopUpTarget(w)}>
                  + Top Up
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
        ) : (
          <EmptyState title="No wallets found" description="Wallets will appear here when an account is provisioned." />
        )
      )}

      {/* Refund Modal */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title="Process Payment Refund"
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Refund Reason"
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
          />
          {refundMutation.isError && (
            <p className="text-xs text-rose-500">{(refundMutation.error as Error).message}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={refundMutation.isPending}
              onClick={() =>
                refundTarget && refundMutation.mutate({ id: refundTarget._id, reason: refundReason })
              }
            >
              Confirm Full Refund
            </Button>
          </div>
        </div>
      </Modal>

      {/* Wallet Top-Up Modal */}
      <Modal
        open={Boolean(topUpTarget)}
        onClose={() => {
          if (checkoutActive || verifyingTopUp) return;
          setTopUpTarget(null);
          setTopUpMessage('');
        }}
        title="Top Up Prepaid Wallet"
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Amount"
            type="number"
            min="1"
            max="100000"
            step="0.01"
            value={topUpAmount}
            onChange={(e) => {
              setTopUpAmount(Number(e.target.value));
              setTopUpMessage('');
            }}
          />
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 px-3 py-2.5">
            <p className="text-xs font-medium text-[var(--text-primary)]">Secure Razorpay checkout</p>
            <p className="mt-1 text-[11px] leading-4 text-[var(--text-muted)]">
              UPI apps and QR, cards, net banking, and supported wallets.
            </p>
          </div>
          {topUpMessage && (
            <p
              role="status"
              className="rounded-lg bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]"
            >
              {topUpMessage}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={checkoutActive || verifyingTopUp}
              onClick={() => {
                setTopUpTarget(null);
                setTopUpMessage('');
              }}
            >
              Cancel
            </Button>
            <Button
              loading={checkoutActive || verifyingTopUp || topUpOrderMutation.isPending}
              disabled={checkoutActive || verifyingTopUp || topUpOrderMutation.isPending}
              onClick={() => void startWalletTopUp()}
            >
              Continue to payment
            </Button>
          </div>
        </div>
      </Modal>

      {/* Printable Invoice Modal */}
      <Modal
        open={Boolean(invoiceModal)}
        onClose={() => setInvoiceModal(null)}
        title={`Tax Invoice ${invoiceModal?.invoiceNumber || ''}`}
      >
        {invoiceModal && (
          <div className="space-y-4 text-xs">
            <div className="flex justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <p className="text-sm font-bold">{invoiceModal.organizationId?.name}</p>
                <p className="text-[var(--text-muted)]">{invoiceModal.organizationId?.address}</p>
                <p className="font-mono text-[11px]">GSTIN/Tax ID: {invoiceModal.organizationId?.taxId}</p>
              </div>
              <div className="text-right">
                <StatusBadge status={invoiceModal.status} />
                <p className="mt-1 text-[var(--text-muted)]">
                  Issued: {formatUtcDate(invoiceModal.issuedAt, timezone)}
                </p>
              </div>
            </div>

            <div>
              <p className="text-[var(--text-muted)]">Billed To:</p>
              <p className="font-semibold">
                {invoiceModal.driverId?.name || invoiceModal.fleetId?.companyName}
              </p>
              <p className="text-[var(--text-muted)]">
                {invoiceModal.driverId?.email || invoiceModal.fleetId?.contactEmail}
              </p>
            </div>

            <table className="w-full border-t border-b border-[var(--border-subtle)]">
              <thead className="text-left text-[11px] uppercase text-[var(--text-muted)]">
                <tr>
                  <th className="py-2">Description</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Unit Price</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(invoiceModal.lineItems || []).map((li: any, i: number) => (
                  <tr key={i}>
                    <td className="py-2">{li.description}</td>
                    <td className="py-2 text-right font-mono">{li.quantity} {li.unit}</td>
                    <td className="py-2 text-right font-mono">
                      {formatCurrency(li.unitPrice, invoiceModal.currency)}
                    </td>
                    <td className="py-2 text-right font-mono">
                      {formatCurrency(li.amount, invoiceModal.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="ml-auto max-w-xs space-y-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(invoiceModal.subtotal, invoiceModal.currency)}</span>
              </div>
              <div className="flex justify-between text-emerald-600">
                <span>Discount</span>
                <span className="font-mono">-{formatCurrency(invoiceModal.discountTotal, invoiceModal.currency)}</span>
              </div>
              {invoiceModal.serviceCharge > 0 && <div className="flex justify-between">
                <span>Service charge</span>
                <span className="font-mono">{formatCurrency(invoiceModal.serviceCharge, invoiceModal.currency)}</span>
              </div>}
              {(invoiceModal.taxBreakdown || []).length > 0
                ? invoiceModal.taxBreakdown.map((tax: any) => <div key={tax.code} className="flex justify-between">
                    <span>{tax.name} ({tax.ratePercent}%){tax.taxInclusive ? ' · included' : ''}</span>
                    <span className="font-mono">{formatCurrency(tax.amount, invoiceModal.currency)}</span>
                  </div>)
                : <div className="flex justify-between">
                    <span>Tax ({invoiceModal.taxRatePercent}%)</span>
                    <span className="font-mono">{formatCurrency(invoiceModal.taxAmount, invoiceModal.currency)}</span>
                  </div>}
              <div className="flex justify-between border-t border-[var(--border-subtle)] pt-1.5 text-sm font-bold">
                <span>Total</span>
                <span className="font-mono">{formatCurrency(invoiceModal.totalAmount, invoiceModal.currency)}</span>
              </div>
            </div>

            <div className="flex justify-end pt-2 no-print">
              <Button variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print / Save PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
