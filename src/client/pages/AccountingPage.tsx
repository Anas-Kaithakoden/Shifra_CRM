import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card, CardBody, CardHeader, ErrorState, Input, PageHeader, Select, StatCard, Textarea } from "../components/ui";
import { apiRequest } from "../lib/api";
import { formatCrmDate, formatCurrencyInr } from "../lib/format";

type TransactionType = "revenue" | "expense" | "withdrawal";
type Scope = "client" | "other";
type Employee = { id: string; name: string };
type Customer = { id: string; name: string; businessName: string | null };
type Transaction = {
  id: string;
  transactionType: TransactionType;
  scope: Scope;
  customerId: string | null;
  customerName: string | null;
  amountPaise: number;
  occurredOn: string;
  note: string | null;
  highlight: "yellow" | "green" | "blue" | "purple" | "pink" | "red" | null;
  employeeId: string;
  employeeName: string | null;
};
type Summary = {
  expectedRevenue: number;
  expectedExpense: number;
  clientReceived: number;
  clientExpense: number;
  outstanding: number;
  otherRevenue: number;
  otherExpense: number;
  withdrawals: number;
  totalRevenue: number;
  totalExpense: number;
  profit: number;
};

const path = "/customers/accounting/transactions";
const queryKey = ["accounting", "transactions"];
const highlightClasses = {
  yellow: "bg-amber-100",
  green: "bg-emerald-100",
  blue: "bg-sky-100",
  purple: "bg-violet-100",
  pink: "bg-pink-100",
  red: "bg-rose-100",
};

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export function AccountingPage() {
  const cache = useQueryClient();
  const [scope, setScope] = useState<Scope>("client");
  const [transactionType, setTransactionType] = useState<TransactionType>("revenue");
  const [employeeId, setEmployeeId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [amount, setAmount] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayKey);
  const [note, setNote] = useState("");

  const query = useQuery({
    queryKey,
    queryFn: () => apiRequest<{ items: Transaction[]; employees: Employee[]; customers: Customer[]; summary: Summary }>(path),
  });
  const save = useMutation({
    mutationFn: (input: { id?: string; delete?: boolean; transactionType?: TransactionType; scope?: Scope; customerId?: string | null; amountPaise?: number; occurredOn?: string; note?: string | null; highlight?: string | null; employeeId?: string }) =>
      input.id && input.delete
        ? apiRequest(path + "/" + input.id, { method: "DELETE" })
        : input.id
          ? apiRequest(path + "/" + input.id, { method: "PATCH", body: input })
          : apiRequest(path, { method: "POST", body: input }),
    onSuccess: () => cache.invalidateQueries({ queryKey }),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const amountPaise = Math.round(Number(amount) * 100);
    if (!employeeId || !amountPaise || !occurredOn) return;
    save.mutate({
      transactionType,
      scope,
      customerId: scope === "client" ? customerId : null,
      amountPaise,
      occurredOn,
      note: note.trim() || undefined,
      employeeId,
    }, {
      onSuccess: () => {
        setAmount("");
        setNote("");
        setCustomerId("");
      },
    });
  };

  if (query.isError) {
    return <ErrorState title="Could not load accounting" message="Refresh to try again." onRetry={() => void query.refetch()} />;
  }
  if (!query.data) return <p>Loading accounting…</p>;

  const data = query.data;
  const summary = data.summary;
  const money = (paise: number) => formatCurrencyInr(paise / 100);

  return (
    <div className="space-y-5">
      <PageHeader title="Accounting" description="Expected client amounts and the transactions that actually happened." />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Expected client revenue" value={money(summary.expectedRevenue)} icon={<ArrowDownLeft className="h-4 w-4" />} hint="From customer/services" />
        <StatCard label="Expected client expense" value={money(summary.expectedExpense)} icon={<ArrowUpRight className="h-4 w-4" />} hint="From customer/services" />
        <StatCard label="Client outstanding" value={money(summary.outstanding)} icon={<Wallet className="h-4 w-4" />} hint="Expected revenue minus received" />
        <StatCard label="Client received" value={money(summary.clientReceived)} icon={<ArrowDownLeft className="h-4 w-4" />} hint="Actual client revenue" />
        <StatCard label="Client expense" value={money(summary.clientExpense)} icon={<ArrowUpRight className="h-4 w-4" />} hint="Actual client-related expense" />
        <div aria-hidden="true" />
        <StatCard label="Other revenue" value={money(summary.otherRevenue)} icon={<ArrowDownLeft className="h-4 w-4" />} />
        <StatCard label="Other expense" value={money(summary.otherExpense)} icon={<ArrowUpRight className="h-4 w-4" />} />
        <div aria-hidden="true" />
        <StatCard label="Total received revenue" value={money(summary.totalRevenue)} icon={<ArrowDownLeft className="h-4 w-4" />} hint="Client + other revenue" />
        <StatCard label="Total expense" value={money(summary.totalExpense)} icon={<ArrowUpRight className="h-4 w-4" />} hint="Client + other expense" />
        <StatCard label={summary.profit >= 0 ? "Total profit" : "Total loss"} value={money(Math.abs(summary.profit))} icon={<Wallet className="h-4 w-4" />} hint="Total revenue minus total expense" className={summary.profit < 0 ? "border-rose-300" : "border-emerald-300"} />
        <StatCard label="Withdrawals" value={money(summary.withdrawals)} icon={<ArrowUpRight className="h-4 w-4" />} />
      </div>

      <Card>
        <CardHeader title="Record a transaction" description="Record only transactions that already happened." />
        <CardBody>
          <form onSubmit={submit} className="grid items-end gap-3 lg:grid-cols-2 xl:grid-cols-4">
            <Select label="Scope" value={scope} onChange={(event) => {
              setScope(event.target.value as Scope);
              setCustomerId("");
            }}>
              <option value="client">Client related</option>
              <option value="other">Other</option>
            </Select>
            <Select label="Transaction type" value={transactionType} onChange={(event) => setTransactionType(event.target.value as TransactionType)}>
              <option value="revenue">Revenue / money received</option>
              <option value="expense">Expense / money spent</option>
              <option value="withdrawal">Withdrawal</option>
            </Select>
            {scope === "client" ? (
              <Select label="Client" value={customerId} onChange={(event) => setCustomerId(event.target.value)} required>
                <option value="">Select a client</option>
                {data.customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>{customer.businessName || customer.name}</option>
                ))}
              </Select>
            ) : <div />}
            <Select label="Employee" value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} required>
              <option value="">Select employee</option>
              {data.employees.map((employee) => (
                <option key={employee.id} value={employee.id}>{employee.name}</option>
              ))}
            </Select>
            <Input label="Amount (INR)" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
            <Input label="Date" type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} required />
            <Textarea label="Description / note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} containerClassName="lg:col-span-2" />
            <Button type="submit" isLoading={save.isPending}>Record transaction</Button>
          </form>
          {save.isError && <p role="alert" className="mt-3 text-sm text-rose-700">Could not save the transaction.</p>}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Transaction history" description="All actual transactions, including migrated other-expense records." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Client / scope</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5">Employee</th>
                <th className="px-4 py-2.5">Highlight</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((item) => (
                <tr key={item.id} className={item.highlight ? highlightClasses[item.highlight] : undefined}>
                  <td className="px-4 py-3 whitespace-nowrap">{formatCrmDate(item.occurredOn)}</td>
                  <td className="px-4 py-3">
                    <Select
                      aria-label={`Change type for ${item.note || "transaction"}`}
                      value={item.transactionType}
                      containerClassName="w-32"
                      disabled={save.isPending}
                      onChange={(event) => save.mutate({ id: item.id, transactionType: event.target.value as TransactionType })}
                    >
                      <option value="revenue">Revenue</option>
                      <option value="expense">Expense</option>
                      <option value="withdrawal">Withdrawal</option>
                    </Select>
                  </td>
                  <td className="px-4 py-3">
                    {item.scope === "client" && item.customerId ? (
                      <Link className="font-medium text-brand-700 hover:underline" to={`/customers/${item.customerId}`}>
                        {item.customerName || "Client"}
                      </Link>
                    ) : "Other"}
                  </td>
                  <td className="px-4 py-3">{item.note || "—"}</td>
                  <td className="px-4 py-3">
                    <Select
                      aria-label={`Change employee for ${item.note || "transaction"}`}
                      value={item.employeeId}
                      containerClassName="w-36"
                      disabled={save.isPending}
                      onChange={(event) => save.mutate({ id: item.id, employeeId: event.target.value })}
                    >
                      {data.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                    </Select>
                  </td>
                  <td className="px-4 py-3">
                    <Select
                      aria-label={`Highlight ${item.note || "transaction"}`}
                      value={item.highlight ?? ""}
                      containerClassName="w-28"
                      disabled={save.isPending}
                      onChange={(event) => save.mutate({ id: item.id, highlight: event.target.value || null })}
                    >
                      <option value="">No color</option>
                      <option value="yellow">Yellow</option>
                      <option value="green">Green</option>
                      <option value="blue">Blue</option>
                      <option value="purple">Purple</option>
                      <option value="pink">Pink</option>
                      <option value="red">Red</option>
                    </Select>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">{money(item.amountPaise)}</td>
                  <td className="px-4 py-3">
                    <button className="text-rose-700 hover:underline" disabled={save.isPending} onClick={() => {
                      if (window.confirm("Delete this transaction?")) save.mutate({ id: item.id, delete: true });
                    }}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
