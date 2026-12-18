import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { AppDatabase } from "../client";
import {
  customerAccountingEntries,
  customers,
  users,
  type CustomerAccountingEntryRow,
  type NewCustomerAccountingEntryRow,
} from "../schema";
import {
  customerScopeConditions,
  type CustomerAccessScope,
} from "./customers.queries";

export interface CustomerAccountingEntryWithUser {
  entry: CustomerAccountingEntryRow;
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
      entry: customerAccountingEntries,
      user: {
        id: users.id,
        fullName: users.fullName,
      },
    })
    .from(customerAccountingEntries)
    .leftJoin(users, eq(customerAccountingEntries.createdBy, users.id))
    .where(eq(customerAccountingEntries.customerId, customerId))
    .orderBy(
      desc(customerAccountingEntries.occurredOn),
      desc(customerAccountingEntries.createdAt),
      desc(customerAccountingEntries.id),
    )
    .all();
}

export async function findCustomerAccountingEntryById(
  db: AppDatabase,
  customerId: string,
  entryId: string,
): Promise<CustomerAccountingEntryRow | undefined> {
  return db
    .select()
    .from(customerAccountingEntries)
    .where(
      and(
        eq(customerAccountingEntries.id, entryId),
        eq(customerAccountingEntries.customerId, customerId),
      ),
    )
    .get();
}

export async function insertCustomerAccountingEntry(
  db: AppDatabase,
  values: NewCustomerAccountingEntryRow,
): Promise<CustomerAccountingEntryRow> {
  return db.insert(customerAccountingEntries).values(values).returning().get();
}

export async function deleteCustomerAccountingEntryById(
  db: AppDatabase,
  customerId: string,
  entryId: string,
): Promise<boolean> {
  const result = await db
    .delete(customerAccountingEntries)
    .where(
      and(
        eq(customerAccountingEntries.id, entryId),
        eq(customerAccountingEntries.customerId, customerId),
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
      customerId: customerAccountingEntries.customerId,
      revenue: sql<number>`coalesce(sum(case when ${customerAccountingEntries.entryType} = 'revenue' then ${customerAccountingEntries.amount} else 0 end), 0)`,
      expense: sql<number>`coalesce(sum(case when ${customerAccountingEntries.entryType} = 'expense' then ${customerAccountingEntries.amount} else 0 end), 0)`,
      entryCount: sql<number>`count(*)`,
    })
    .from(customerAccountingEntries)
    .innerJoin(
      customers,
      eq(customerAccountingEntries.customerId, customers.id),
    )
    .where(
      and(
        ne(customers.status, "archived"),
        ...customerScopeConditions(access),
      ),
    )
    .groupBy(customerAccountingEntries.customerId)
    .all();

  return rows.map((row) => ({
    customerId: row.customerId,
    revenue: Number(row.revenue ?? 0),
    expense: Number(row.expense ?? 0),
    entryCount: Number(row.entryCount ?? 0),
  }));
}
