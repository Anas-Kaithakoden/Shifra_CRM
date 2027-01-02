import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TrendingUp, Wallet, IndianRupee } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card, CardBody, CardHeader, Input, PageHeader, Select, StatCard, ErrorState } from "../components/ui";
import { apiRequest } from "../lib/api";
import { formatCurrencyInr as money } from "../lib/format";

type Expense = {
  id: string;
  description: string;
  spentOn: string;
  amountPaise: number;
  employeeId: string;
  employeeName: string | null;
};

type Employee = {
  id: string;
  name: string;
};

type Funding = {
  id: string;
  employeeId: string;
  employeeName: string;
  amount: number;
  fundedOn: string;
  note: string | null;
};

const path = "/customers/accounting/expenses";
const fundingPath = "/customers/accounting/funding";
const queryKey = ["customers", "accounting", "expenses"];

export function OtherExpensesPage() {
  const cache = useQueryClient();
  const query = useQuery({
    queryKey,
    staleTime: 0,
    queryFn: () =>
      apiRequest<{
        clientProfit: number;
        expenses: Expense[];
        employees: Employee[];
      }>(path),
  });
  const save = useMutation({
    mutationFn: (input:
      | Omit<Expense, "id" | "employeeName">
      | { id: string; employeeId: string }
      | string) =>
      typeof input === "string"
        ? apiRequest(path + "/" + input, { method: "DELETE" })
        : "id" in input
          ? apiRequest(path + "/" + input.id, { method: "PATCH", body: { employeeId: input.employeeId } })
          : apiRequest(path, { method: "POST", body: input }),
    onSuccess: () => cache.invalidateQueries({ queryKey }),
  });
  const fundingQuery = useQuery({
    queryKey: [fundingPath],
    queryFn: () => apiRequest<{ items: Funding[]; employees: Employee[] }>(fundingPath),
  });
  const saveFunding = useMutation({
    mutationFn: (input: { id?: string; employeeId: string; amount: number; fundedOn: string; note?: string }) =>
      input.id
        ? apiRequest(fundingPath + "/" + input.id, { method: "DELETE" })
        : apiRequest(fundingPath, { method: "POST", body: input }),
    onSuccess: () => cache.invalidateQueries({ queryKey: [fundingPath] }),
  });

  const data = query.data;
  const total = data?.expenses.reduce((sum, item) => sum + item.amountPaise, 0) ?? 0;
  const net = Math.round((data?.clientProfit ?? 0) * 100) - total;
  const employeeSpending = (data?.expenses ?? []).reduce(
    (totals, expense) => {
      const name = expense.employeeName ?? expense.employeeId;
      totals.set(name, (totals.get(name) ?? 0) + expense.amountPaise);
      return totals;
    },
    new Map<string, number>(),
  );
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });

  return (
    <div className="space-y-5">
      <PageHeader title="Other expenses" description="All-time profit after other business expenses. Profit is contract revenue minus client costs."
        actions={<Link className="text-sm font-medium text-brand-700 hover:underline" to="/customers/accounting">Back to accounting</Link>} />
      {query.isError ? (
        <ErrorState title="Could not load expenses" message="Refresh to see the latest totals." onRetry={() => void query.refetch()} />
      ) : !data ? <p>Loading expenses…</p> : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <StatCard label="Client profit" value={money(data.clientProfit)} icon={<TrendingUp size={16} />} hint="Contract revenue minus client expenses" />
            <StatCard label="Other expenses" value={money(total / 100)} icon={<Wallet size={16} />} hint="Non-client costs" />
            <StatCard label={net < 0 ? "Net loss" : "Net profit"} value={money(net / 100)} icon={<IndianRupee size={16} />}
              hint="Client profit minus other expenses" className={net < 0 ? "border-rose-300" : "border-emerald-300"} />
          </div>
          <Card>
            <CardHeader title="Employee spending" description="Total other expenses by employee" />
            <CardBody>
              {employeeSpending.size === 0 ? (
                <p className="text-sm text-slate-500">No employee spending recorded yet.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from(employeeSpending.entries())
                    .sort(([left], [right]) => left.localeCompare(right))
                    .map(([employee, amount]) => (
                      <div key={employee} className="rounded-lg border border-slate-200 p-3">
                        <p className="text-sm font-medium text-slate-700">{employee}</p>
                        <p className="mt-1 font-semibold text-slate-900">{money(amount / 100)}</p>
                      </div>
                    ))}
                </div>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Permanent employee funding" description="Cash contributed by employees; this is not client revenue or profit." />
            <CardBody className="space-y-4">
              <form className="grid items-end gap-3 lg:grid-cols-[1fr_1fr_1fr_2fr_auto]" onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const fields = new FormData(form);
                saveFunding.mutate({
                  employeeId: String(fields.get("fundingEmployeeId")),
                  amount: Number(fields.get("fundingAmount")),
                  fundedOn: String(fields.get("fundingDate")),
                  note: String(fields.get("fundingNote")).trim() || undefined,
                }, { onSuccess: () => form.reset() });
              }}>
                <Select label="Employee" name="fundingEmployeeId" required disabled={saveFunding.isPending}>
                  <option value="">Select employee</option>
                  {(fundingQuery.data?.employees ?? []).map((employee) => (
                    <option key={employee.id} value={employee.id}>{employee.name}</option>
                  ))}
                </Select>
                <Input label="Amount (INR)" name="fundingAmount" type="number" min="0.01" step="0.01" required disabled={saveFunding.isPending} />
                <Input label="Date" name="fundingDate" type="date" defaultValue={today} required disabled={saveFunding.isPending} />
                <Input label="Note" name="fundingNote" maxLength={500} disabled={saveFunding.isPending} />
                <Button type="submit" disabled={saveFunding.isPending}>Add funding</Button>
              </form>
              {fundingQuery.isError ? (
                <p className="text-sm text-rose-700">Could not load employee funding.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {(fundingQuery.data?.items ?? []).map((funding) => (
                    <div key={funding.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{funding.employeeName}</p>
                        <p className="text-xs text-slate-500">{funding.fundedOn}{funding.note ? ` · ${funding.note}` : ""}</p>
                      </div>
                      <span className="font-semibold">{money(funding.amount)}</span>
                      <button className="text-rose-700 hover:underline" disabled={saveFunding.isPending} onClick={() => {
                        if (window.confirm(`Delete ${funding.employeeName}'s funding of ${money(funding.amount)}?`)) saveFunding.mutate({ id: funding.id, employeeId: funding.employeeId, amount: funding.amount, fundedOn: funding.fundedOn });
                      }}>Delete</button>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Add an expense" />
            <CardBody>
              <form className="grid items-end gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]" onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const fields = new FormData(form);
                save.mutate({
                  description: String(fields.get("description")).trim(),
                  spentOn: String(fields.get("spentOn")),
                  amountPaise: Math.round(Number(fields.get("amount")) * 100),
                  employeeId: String(fields.get("employeeId")),
                }, { onSuccess: () => form.reset() });
              }}>
                <Input label="Description" name="description" placeholder="SIM recharge, ad campaign…" required pattern=".*\S.*" maxLength={160} disabled={save.isPending} />
                <Input label="Amount (INR)" name="amount" type="number" min="0.01" step="0.01" max="999999999.99" required disabled={save.isPending} />
                <Input label="Date" name="spentOn" type="date" defaultValue={today} required disabled={save.isPending} />
                <Select label="Employee" name="employeeId" required disabled={save.isPending}>
                  <option value="">Select employee</option>
                  {(data.employees ?? []).map((employee) => (
                    <option key={employee.id} value={employee.id}>{employee.name}</option>
                  ))}
                </Select>
                <Button type="submit" disabled={save.isPending}>Add expense</Button>
              </form>
            </CardBody>
          </Card>
          {save.isError && <p role="alert" className="text-sm text-rose-700">Could not save the change. Please try again.</p>}
          <Card>
            <CardHeader title="Expense history" description="Most recent expenses first" />
            <ul className="divide-y divide-slate-100">
              {data.expenses.map((expense) => (
                <li key={expense.id} className="flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1 break-words font-medium">
                    {expense.description}
                    <time className="block text-xs text-slate-500" dateTime={expense.spentOn}>
                      {new Date(expense.spentOn + "T00:00:00").toLocaleDateString("en-IN", { dateStyle: "medium" })}
                    </time>
                    <span className="block text-xs text-slate-500">Employee: {expense.employeeName ?? expense.employeeId}</span>
                  </div>
                  <span className="font-semibold tabular-nums sm:text-right">{money(expense.amountPaise / 100)}</span>
                  <Select
                    aria-label={`Change employee for ${expense.description}`}
                    value={expense.employeeId}
                    disabled={save.isPending}
                    containerClassName="w-full sm:w-44"
                    onChange={(event) => save.mutate({ id: expense.id, employeeId: event.target.value })}
                  >
                    {(data.employees ?? []).map((employee) => (
                      <option key={employee.id} value={employee.id}>{employee.name}</option>
                    ))}
                  </Select>
                  <button className="self-end text-rose-700 hover:underline sm:self-auto" disabled={save.isPending} onClick={() => {
                    if (window.confirm(`Delete ${expense.description} (${money(expense.amountPaise / 100)})?`)) save.mutate(expense.id);
                  }}>Delete</button>
                </li>
              ))}
            </ul>
            {!data.expenses.length && <CardBody>No other expenses recorded yet.</CardBody>}
          </Card>
        </>
      )}
    </div>
  );
}
