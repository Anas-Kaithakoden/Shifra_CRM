import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { hasPermission } from "../lib/permissions";
import { PERMISSIONS } from "../../shared/types/permissions";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Banknote,
  IndianRupee,
  Plus,
  Search,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  CUSTOMER_STATUS_LABELS,
  type CustomerStatus,
} from "../../shared/constants/customers";
import type { AccountingClientDto } from "../../shared/types/customers";
import { customersService } from "../services/customers.service";
import { CustomerAccountingEntryForm } from "../components/customers";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Skeleton,
  StatCard,
} from "../components/ui";
import { formatCrmDateTime, formatCurrencyInr } from "../lib/format";
import { apiRequest } from "../lib/api";

const STATUS_VARIANTS: Record<
  CustomerStatus,
  "success" | "warning" | "neutral"
> = {
  active: "success",
  inactive: "warning",
  archived: "neutral",
};

function AccountingRow({
  client,
  onAddEntry,
  onRecordReceived,
}: {
  client: AccountingClientDto;
  onAddEntry: (client: AccountingClientDto) => void;
  onRecordReceived: (client: AccountingClientDto) => void;
}) {
  return (
    <tr className="transition-colors hover:bg-slate-50/80">
      <td className="px-4 py-3">
        <Link to={`/customers/${client.customerId}`} className="block max-w-[18rem]">
          <span className="block truncate font-medium text-slate-900 hover:text-brand-700">
            {client.businessName ?? client.customerName}
          </span>
          <span className="mt-0.5 block text-xs text-slate-400">
            {client.customerNumber} · {client.customerName}
          </span>
        </Link>
      </td>
      <td className="px-4 py-3">
        <Badge variant={STATUS_VARIANTS[client.status]}>
          {CUSTOMER_STATUS_LABELS[client.status]}
        </Badge>
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
        {formatCrmDateTime(client.createdAt)}
      </td>
      <td className="px-4 py-3 text-right font-medium text-slate-800">
        {formatCurrencyInr(client.revenue)}
      </td>
      <td className="px-4 py-3 text-right font-medium text-emerald-700">
        {formatCurrencyInr(client.received)}
      </td>
      <td className="px-4 py-3 text-right font-medium text-amber-700">
        {formatCurrencyInr(client.outstanding)}
      </td>
      <td className="px-4 py-3 text-right text-slate-600">
        {formatCurrencyInr(client.expense)}
      </td>
      <td className="px-4 py-3 text-right text-xs text-slate-400">
        {client.serviceCount}
      </td>
      <td className="px-4 py-3 text-right text-xs text-slate-400">
        {client.entryCount}
      </td>
      <td className="px-4 py-3">
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            leftIcon={<IndianRupee className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onRecordReceived(client)}
          >
            Money received
          </Button>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onAddEntry(client)}
          >
            Add entry
          </Button>
        </div>
      </td>
    </tr>
  );
}

export function AccountingPage() {
  const { user } = useAuth();
  const canManageAccounting = hasPermission(user, PERMISSIONS.MANAGE_EXPENSES);
  const [search, setSearch] = useState("");
  const [entryTarget, setEntryTarget] = useState<{
    customerId: string;
    label: string;
  } | null>(null);
  const [receivedTarget, setReceivedTarget] = useState<{
    customerId: string;
    label: string;
  } | null>(null);
  const accountingQuery = useQuery({
    queryKey: ["customers", "accounting"],
    queryFn: () => customersService.accounting(),
  });
  const expenseQuery = useQuery({
    queryKey: ["customers", "accounting", "expenses"],
    queryFn: () => apiRequest<{ expenses: Array<{ amountPaise: number }> }>(
      "/customers/accounting/expenses",
    ),
    enabled: canManageAccounting,
  });
  const fundingQuery = useQuery({
    queryKey: ["/customers/accounting/funding"],
    queryFn: () => apiRequest<{ items: Array<{ amount: number }> }>(
      "/customers/accounting/funding",
    ),
    enabled: canManageAccounting,
  });

  const data = accountingQuery.data;
  const otherExpenses = expenseQuery.data?.expenses.reduce(
    (sum, expense) => sum + expense.amountPaise,
    0,
  ) ?? 0;
  const employeeFunding = fundingQuery.data?.items.reduce(
    (sum, funding) => sum + funding.amount,
    0,
  ) ?? 0;
  const cashBalance = employeeFunding + (data?.totals.received ?? 0) - (otherExpenses / 100) - (data?.totals.expense ?? 0);
  const items = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term || !data) {
      return data?.items ?? [];
    }
    return (data.items ?? []).filter((client) =>
      [
        client.customerName,
        client.businessName,
        client.customerNumber,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(term)),
    );
  }, [data, search]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Accounting"
        actions={hasPermission(user, PERMISSIONS.MANAGE_EXPENSES) && (
          <Link className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            to="/customers/accounting/expenses">Other expenses &amp; net profit</Link>
        )}
        description="Revenue, expense and net profit for every active client, from services and manual entries."
      />

      {accountingQuery.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : accountingQuery.isError ? (
        <ErrorState
          title="Could not load accounting data"
          message="Please refresh the page and try again."
          onRetry={() => void accountingQuery.refetch()}
        />
      ) : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Expected revenue"
              value={formatCurrencyInr(data.totals.contractedRevenue)}
              icon={<IndianRupee className="h-4 w-4" aria-hidden="true" />}
              hint="Total agreed client revenue"
            />
            <StatCard
              label="Received revenue"
              value={formatCurrencyInr(data.totals.received)}
              icon={<IndianRupee className="h-4 w-4" aria-hidden="true" />}
              hint="Actual client payments received"
            />
            <StatCard
              label="Outstanding receivable"
              value={formatCurrencyInr(data.totals.outstanding)}
              icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
              hint="Expected revenue minus received"
            />
            <StatCard
              label="Cash balance"
              value={formatCurrencyInr(cashBalance)}
              icon={<Banknote className="h-4 w-4" aria-hidden="true" />}
              hint="Funding + received revenue - all expenses"
            />
            <StatCard
              label="Client expenses"
              value={formatCurrencyInr(data.totals.expense)}
              icon={<Wallet className="h-4 w-4" aria-hidden="true" />}
              hint="Costs assigned to clients"
            />
            <StatCard
              label="Other expenses"
              value={formatCurrencyInr(otherExpenses / 100)}
              icon={<Wallet className="h-4 w-4" aria-hidden="true" />}
              hint="Business expenses"
            />
            <StatCard
              label="Employee funding"
              value={formatCurrencyInr(employeeFunding)}
              icon={<Banknote className="h-4 w-4" aria-hidden="true" />}
              hint="Permanent funding, not revenue"
            />
            <StatCard
              label="Clients"
              value={data.totals.clients}
              icon={<Building2 className="h-4 w-4" aria-hidden="true" />}
              hint="Active and inactive, sorted by revenue"
            />
          </div>

          <Card>
            <CardHeader
              title="Client profitability"
              description="Open a client to review each service's numbers. Archived clients are excluded."
              action={
                <div className="w-full sm:w-64">
                  <Input
                    placeholder="Search clients"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    leadingIcon={
                      <Search className="h-4 w-4" aria-hidden="true" />
                    }
                    aria-label="Search clients"
                  />
                </div>
              }
            />
            <CardBody className="p-0">
              {items.length === 0 ? (
                <EmptyState
                  title="No clients found"
                  description="Add revenue and expense to a customer or its services to see them here."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[56rem] text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Client</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Created</th>
                        <th className="px-4 py-2.5 text-right">Expected Revenue</th>
                        <th className="px-4 py-2.5 text-right">Received</th>
                        <th className="px-4 py-2.5 text-right">Outstanding</th>
                        <th className="px-4 py-2.5 text-right">Client Expense</th>
                        <th className="px-4 py-2.5 text-right">Services</th>
                        <th className="px-4 py-2.5 text-right">Entries</th>
                        <th className="px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((client) => (
                        <AccountingRow
                          key={client.customerId}
                          client={client}
                          onAddEntry={(target) =>
                            setEntryTarget({
                              customerId: target.customerId,
                              label: target.businessName ?? target.customerName,
                            })
                          }
                          onRecordReceived={(target) =>
                            setReceivedTarget({
                              customerId: target.customerId,
                              label: target.businessName ?? target.customerName,
                            })
                          }
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </>
      ) : null}

      <CustomerAccountingEntryForm
        open={entryTarget !== null}
        onClose={() => setEntryTarget(null)}
        customerId={entryTarget?.customerId ?? ""}
        customerLabel={entryTarget?.label}
      />
      <CustomerAccountingEntryForm
        open={receivedTarget !== null}
        onClose={() => setReceivedTarget(null)}
        customerId={receivedTarget?.customerId ?? ""}
        customerLabel={receivedTarget?.label}
        mode="received"
      />
    </div>
  );
}
