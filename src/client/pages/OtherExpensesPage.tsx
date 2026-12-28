import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TrendingUp, Wallet, IndianRupee } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card, CardBody, CardHeader, Input, PageHeader, StatCard, ErrorState } from "../components/ui";
import { apiRequest } from "../lib/api";
import { formatCurrencyInr as money } from "../lib/format";

type Expense = {
  id: string;
  description: string;
  spentOn: string;
  amountPaise: number;
};

const path = "/customers/accounting/expenses";
const queryKey = ["customers", "accounting", "expenses"];

export function OtherExpensesPage() {
  const cache = useQueryClient();
  const query = useQuery({
    queryKey,
    staleTime: 0,
    queryFn: () =>
      apiRequest<{
        clientReceived: number;
        clientExpense: number;
        expenses: Expense[];
      }>(path),
  });
  const save = useMutation({
    mutationFn: (input: Omit<Expense, "id"> | string) =>
      typeof input === "string"
        ? apiRequest(path + "/" + input, { method: "DELETE" })
        : apiRequest(path, { method: "POST", body: input }),
    onSuccess: () => cache.invalidateQueries({ queryKey }),
  });

  const data = query.data;
  const total = data?.expenses.reduce((sum, item) => sum + item.amountPaise, 0) ?? 0;
  const clientExpensePaise = Math.round((data?.clientExpense ?? 0) * 100);
  const receivedPaise = Math.round((data?.clientReceived ?? 0) * 100);
  const net = receivedPaise - clientExpensePaise - total;
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });

  return (
    <div className="space-y-5">
      <PageHeader title="Other expenses" description="All-time received money and profit after client costs and other business expenses."
        actions={<Link className="text-sm font-medium text-brand-700 hover:underline" to="/customers/accounting">Back to accounting</Link>} />
      {query.isError ? (
        <ErrorState title="Could not load expenses" message="Refresh to see the latest totals." onRetry={() => void query.refetch()} />
      ) : !data ? <p>Loading expenses…</p> : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <StatCard label="Received money" value={money(data.clientReceived)} icon={<TrendingUp size={16} />} hint="Revenue actually received from clients" />
            <StatCard label="Other expenses" value={money(total / 100)} icon={<Wallet size={16} />} hint="Non-client costs" />
            <StatCard label={net < 0 ? "Net loss" : "Net profit"} value={money(net / 100)} icon={<IndianRupee size={16} />}
              hint="Received money minus client costs and other expenses" className={net < 0 ? "border-rose-300" : "border-emerald-300"} />
          </div>
          <Card>
            <CardHeader title="Add an expense" />
            <CardBody>
              <form className="grid items-end gap-3 lg:grid-cols-[2fr_1fr_1fr_auto]" onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const fields = new FormData(form);
                save.mutate({
                  description: String(fields.get("description")).trim(),
                  spentOn: String(fields.get("spentOn")),
                  amountPaise: Math.round(Number(fields.get("amount")) * 100),
                }, { onSuccess: () => form.reset() });
              }}>
                <Input label="Description" name="description" placeholder="SIM recharge, ad campaign…" required pattern=".*\S.*" maxLength={160} disabled={save.isPending} />
                <Input label="Amount (INR)" name="amount" type="number" min="0.01" step="0.01" max="999999999.99" required disabled={save.isPending} />
                <Input label="Date" name="spentOn" type="date" defaultValue={today} required disabled={save.isPending} />
                <Button type="submit" disabled={save.isPending}>Add expense</Button>
              </form>
            </CardBody>
          </Card>
          {save.isError && <p role="alert" className="text-sm text-rose-700">Could not save the change. Please try again.</p>}
          <Card>
            <CardHeader title="Expense history" description="Most recent expenses first" />
            <ul className="divide-y divide-slate-100">
              {data.expenses.map((expense) => (
                <li key={expense.id} className="flex items-center gap-4 p-4 text-sm">
                  <div className="min-w-0 flex-1 break-words font-medium">
                    {expense.description}
                    <time className="block text-xs text-slate-500" dateTime={expense.spentOn}>
                      {new Date(expense.spentOn + "T00:00:00").toLocaleDateString("en-IN", { dateStyle: "medium" })}
                    </time>
                  </div>
                  <span className="font-semibold tabular-nums">{money(expense.amountPaise / 100)}</span>
                  <button className="text-rose-700 hover:underline" disabled={save.isPending} onClick={() => {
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
