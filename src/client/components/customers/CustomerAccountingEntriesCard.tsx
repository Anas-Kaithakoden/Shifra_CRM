import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Receipt, Trash2 } from "lucide-react";
import {
  CUSTOMER_ACCOUNTING_ENTRY_TYPE_LABELS,
} from "../../../shared/constants/customers";
import type { CustomerAccountingEntryDto } from "../../../shared/types/customers";
import { useToast } from "../../hooks/useToast";
import { ApiError } from "../../lib/api";
import { formatCrmDate, formatCurrencyInr } from "../../lib/format";
import { customersService } from "../../services/customers.service";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
} from "../ui";
import { CustomerAccountingEntryForm } from "./CustomerAccountingEntryForm";

export function CustomerAccountingEntriesCard({
  customerId,
  entries,
  canManage,
}: {
  customerId: string;
  entries: CustomerAccountingEntryDto[];
  canManage: boolean;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] =
    useState<CustomerAccountingEntryDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const removeMutation = useMutation({
    mutationFn: (entryId: string) =>
      customersService.removeAccountingEntry(customerId, entryId),
    onSuccess: async () => {
      toast({
        title: "Entry removed",
        description: "The customer's totals have been recalculated.",
        variant: "success",
      });
      setDeleteTarget(null);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : "Could not remove this entry. Please try again.",
      );
    },
  });

  return (
    <Card>
      <CardHeader
        title="Manual revenue & expenses"
        description="Dated entries you record by hand. They are included in the totals above."
        action={
          canManage ? (
            <Button
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => setAddOpen(true)}
            >
              Add entry
            </Button>
          ) : null
        }
      />
      <CardBody className="p-0">
        {error ? (
          <p className="mx-5 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        ) : null}
        {entries.length === 0 ? (
          <EmptyState
            icon={<Receipt className="h-5 w-5" aria-hidden="true" />}
            title="No manual entries"
            description="Record a payment received or a cost paid to include it in this customer's profit."
            action={
              canManage ? (
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  Add the first entry
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Note</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  {canManage ? <th className="px-4 py-2.5" /> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 text-slate-600">
                      {formatCrmDate(entry.occurredOn)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          entry.entryType === "revenue" ? "success" : "warning"
                        }
                      >
                        {CUSTOMER_ACCOUNTING_ENTRY_TYPE_LABELS[entry.entryType]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {entry.note ? (
                        <span className="text-slate-700">{entry.note}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-medium ${
                        entry.entryType === "revenue"
                          ? "text-emerald-700"
                          : "text-rose-600"
                      }`}
                    >
                      {entry.entryType === "expense" ? "−" : ""}
                      {formatCurrencyInr(entry.amount)}
                    </td>
                    {canManage ? (
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Remove ${CUSTOMER_ACCOUNTING_ENTRY_TYPE_LABELS[entry.entryType].toLowerCase()} entry`}
                          onClick={() => setDeleteTarget(entry)}
                          disabled={removeMutation.isPending}
                        >
                          <Trash2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
      <CustomerAccountingEntryForm
        open={addOpen}
        onClose={() => setAddOpen(false)}
        customerId={customerId}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove accounting entry?"
        description={`This will remove the ${deleteTarget ? CUSTOMER_ACCOUNTING_ENTRY_TYPE_LABELS[deleteTarget.entryType].toLowerCase() : ""} entry of ${formatCurrencyInr(deleteTarget?.amount)} and recalculate this customer's totals.`}
        confirmLabel="Remove entry"
        isLoading={removeMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) {
            removeMutation.mutate(deleteTarget.id);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </Card>
  );
}
