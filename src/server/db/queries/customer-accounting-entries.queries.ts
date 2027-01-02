import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { AppDatabase } from "../client";
import {
  accountingTransactions,
  customers,
  users,
  type AccountingTransactionRow,
  type NewAccountingTransactionRow,
} from "../schema";
import {
  customerScopeConditions,
  type CustomerAccessScope,
} from "./customers.queries";

export interface CustomerAccountingEntryWithUser {
  entry: AccountingTransactionRow;
  user: {
    id: string | null;
    fullName: string | null;
  } | null;
}

export interface CustomerAccountingEntryTotals {
  customerId: string;
  revenue: number;
  expense: number;
  entryCount: number;
}

export async function listCustomerAccountingEntries(
  db: AppDatabase,
  customerId: string,
): Promise<CustomerAccountingEntryWithUser[]> {
  return db
    .select({
      entry: accountingTransactions,
      user: {
        id: users.id,
        fullName: users.fullName,
      },
    })
    .from(accountingTransactions)
    .leftJoin(users, eq(accountingTransactions.createdBy, users.id))
    .where(and(eq(accountingTransactions.customerId, customerId), eq(accountingTransactions.scope, "client")))
    .orderBy(
      desc(accountingTransactions.occurredOn),
      desc(accountingTransactions.createdAt),
      desc(accountingTransactions.id),
    )
    .all();
}

export async function findCustomerAccountingEntryById(
  db: AppDatabase,
  customerId: string,
  entryId: string,
): Promise<AccountingTransactionRow | undefined> {
  return db
    .select()
    .from(accountingTransactions)
    .where(
      and(
        eq(accountingTransactions.id, entryId),
        eq(accountingTransactions.customerId, customerId),
      ),
    )
    .get();
}

export async function insertCustomerAccountingEntry(
  db: AppDatabase,
  values: NewAccountingTransactionRow,
): Promise<AccountingTransactionRow> {
  return db.insert(accountingTransactions).values(values).returning().get();
}

export async function deleteCustomerAccountingEntryById(
  db: AppDatabase,
  customerId: string,
  entryId: string,
): Promise<boolean> {
  const result = await db
    .delete(accountingTransactions)
    .where(
      and(
        eq(accountingTransactions.id, entryId),
        eq(accountingTransactions.customerId, customerId),
      ),
    )
    .run();
  return Number(result.meta.changes ?? 0) > 0;
}

/** Manual revenue/expense totals for the accounting report. */
export async function listCustomerAccountingEntryTotals(
  db: AppDatabase,
  access: CustomerAccessScope,
): Promise<CustomerAccountingEntryTotals[]> {
  const rows = await db
    .select({
      customerId: accountingTransactions.customerId,
      revenue: sql<number>`coalesce(sum(case when ${accountingTransactions.transactionType} = 'revenue' then ${accountingTransactions.amountPaise} else 0 end), 0)`,
      expense: sql<number>`coalesce(sum(case when ${accountingTransactions.transactionType} = 'expense' then ${accountingTransactions.amountPaise} else 0 end), 0)`,
      entryCount: sql<number>`count(*)`,
    })
    .from(accountingTransactions)
    .innerJoin(
      customers,
      eq(accountingTransactions.customerId, customers.id),
    )
    .where(
      and(
        ne(customers.status, "archived"),
        eq(accountingTransactions.scope, "client"),
        ...customerScopeConditions(access),
      ),
    )
    .groupBy(accountingTransactions.customerId)
    .all();

  return rows.map((row) => ({
    customerId: row.customerId!,
    revenue: Number(row.revenue ?? 0) / 100,
    expense: Number(row.expense ?? 0) / 100,
    entryCount: Number(row.entryCount ?? 0),
  }));
}
