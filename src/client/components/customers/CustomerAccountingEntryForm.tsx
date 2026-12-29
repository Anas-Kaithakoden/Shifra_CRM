import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CUSTOMER_ACCOUNTING_ENTRY_TYPES,
  CUSTOMER_ACCOUNTING_ENTRY_TYPE_LABELS,
  type CustomerAccountingEntryType,
} from "../../../shared/constants/customers";
import { useToast } from "../../hooks/useToast";
import { ApiError } from "../../lib/api";
import { customersService } from "../../services/customers.service";
import { Button, Input, Modal, Select, Textarea } from "../ui";

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function CustomerAccountingEntryForm({
  open,
  onClose,
  customerId,
  customerLabel,
  mode = "all",
}: {
  open: boolean;
  onClose: () => void;
  customerId: string;
  customerLabel?: string;
  mode?: "all" | "received";
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [entryType, setEntryType] =
    useState<CustomerAccountingEntryType>("revenue");
  const [amount, setAmount] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayKey);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setEntryType("revenue");
    setAmount("");
    setOccurredOn(todayKey());
    setNote("");
    setFormError(null);
  }, [open, customerId, mode]);

  const mutation = useMutation({
    mutationFn: () =>
      customersService.addAccountingEntry(customerId, {
        entryType,
        amount: Number(amount),
        occurredOn,
        note: note.trim() || undefined,
      }),
    onSuccess: async () => {
      toast({
        title:
          entryType === "revenue" ? "Revenue recorded" : "Expense recorded",
        description: `The entry has been added${customerLabel ? ` to ${customerLabel}` : ""}.`,
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      onClose();
    },
    onError: (error) => {
      setFormError(
        error instanceof ApiError
          ? error.message
          : "Could not record this entry. Please try again.",
      );
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setFormError("Enter an amount greater than zero.");
      return;
    }
    if (!occurredOn) {
      setFormError("Choose the date this entry applies to.");
      return;
    }
    setFormError(null);
    mutation.mutate();
  };

  const handleClose = () => {
    if (!mutation.isPending) {
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={mode === "received" ? "Record money received" : "Add accounting entry"}
      description={
        mode === "received"
          ? "Record an installment received from this client on a specific date."
          : "Record revenue received or an expense paid on a specific date."
      }
      footer={
        <>
          <Button
            variant="outline"
            onClick={handleClose}
            disabled={mutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="customer-accounting-entry-form"
            isLoading={mutation.isPending}
          >
            {mode === "received" ? "Record received" : "Add entry"}
          </Button>
        </>
      }
    >
      <form
        id="customer-accounting-entry-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {formError ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {formError}
          </p>
        ) : null}
        {mode === "all" ? (
          <Select
            label="Entry type"
            value={entryType}
            onChange={(event) =>
              setEntryType(event.target.value as CustomerAccountingEntryType)
            }
          >
            {CUSTOMER_ACCOUNTING_ENTRY_TYPES.map((type) => (
              <option key={type} value={type}>
                {CUSTOMER_ACCOUNTING_ENTRY_TYPE_LABELS[type]}
              </option>
            ))}
          </Select>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Amount (₹)"
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
            required
          />
          <Input
            label="Date"
            type="date"
            value={occurredOn}
            onChange={(event) => setOccurredOn(event.target.value)}
            required
          />
        </div>
        <Textarea
          label={mode === "received" ? "Installment / note" : "Note"}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          placeholder={
            mode === "received"
              ? "e.g. Installment 1, final payment"
              : "e.g. Final payment received"
          }
          hint="Optional. Visible on the customer's accounting history."
        />
      </form>
    </Modal>
  );
}
