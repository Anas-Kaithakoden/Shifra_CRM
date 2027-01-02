import { Hono } from "hono";
import { desc, eq } from "drizzle-orm";
import { accountingTransactions, customers, users } from "../db/schema";
import { z } from "zod";
import { PERMISSIONS } from "../../shared/types/permissions";
import type { AppEnv } from "../config";
import { createDb } from "../db/client";
import { getClientIp } from "../lib/request";
import { buildPagination, ok, paginated } from "../lib/response";
import { parseJson, parseParams, parseQuery } from "../lib/validation";
import { requireAuth, requirePermission } from "../middleware/auth";
import { requireCsrf } from "../middleware/csrf";
import { idParamSchema } from "../schemas/common.schema";
import {
  createCustomerAccountingEntrySchema,
  createCustomerActivitySchema,
  createCustomerContactSchema,
  createCustomerNoteSchema,
  createCustomerServiceSchema,
  createCustomerSchema,
  duplicateCustomerQuerySchema,
  linkCustomerLeadSchema,
  listCustomerActivitiesQuerySchema,
  listCustomerRenewalsQuerySchema,
  listCustomersQuerySchema,
  updateCustomerContactSchema,
  updateCustomerSchema,
} from "../schemas/customers.schema";
import {
  addCustomerAccountingEntryForActor,
  addCustomerActivityForActor,
  addCustomerContactForActor,
  addCustomerNoteForActor,
  addCustomerServiceForActor,
  archiveCustomerForActor,
  checkDuplicateCustomersForActor,
  createCustomerForActor,
  deleteCustomerPermanentlyForActor,
  getCustomerAccountingForActor,
  getCustomerForActor,
  linkLeadToCustomerForActor,
  listCustomerAccountingEntriesForActor,
  listCustomerActivitiesForActor,
  listCustomerRenewalsForActor,
  listCustomersForActor,
  removeCustomerAccountingEntryForActor,
  removeCustomerContactForActor,
  restoreCustomerForActor,
  updateCustomerContactForActor,
  updateCustomerForActor,
} from "../services/customers.service";

const contactParamsSchema = z.object({
  id: z.uuid("Invalid customer identifier."),
  contactId: z.uuid("Invalid contact identifier."),
});

const accountingEntryParamsSchema = z.object({
  id: z.uuid("Invalid customer identifier."),
  entryId: z.uuid("Invalid accounting entry identifier."),
});

export const customersRoutes = new Hono<AppEnv>();

const transactionsPath = "/accounting/transactions";
const manageExpenses = requirePermission(PERMISSIONS.MANAGE_EXPENSES);

customersRoutes.get(transactionsPath, requireAuth, manageExpenses, async (c) => {
  const db = createDb(c.env.DB);
  const [items, employees, customerRows, accounting] = await Promise.all([
    db.select({
      id: accountingTransactions.id,
      transactionType: accountingTransactions.transactionType,
      scope: accountingTransactions.scope,
      customerId: accountingTransactions.customerId,
      customerName: customers.name,
      amountPaise: accountingTransactions.amountPaise,
      occurredOn: accountingTransactions.occurredOn,
      note: accountingTransactions.note,
      highlight: accountingTransactions.highlight,
      employeeId: accountingTransactions.employeeId,
      employeeName: users.fullName,
    }).from(accountingTransactions)
      .leftJoin(customers, eq(accountingTransactions.customerId, customers.id))
      .leftJoin(users, eq(accountingTransactions.employeeId, users.id))
      .orderBy(desc(accountingTransactions.occurredOn), desc(accountingTransactions.createdAt)),
    db.select({ id: users.id, name: users.fullName }).from(users)
      .where(eq(users.isActive, true)).orderBy(users.fullName),
    db.select({ id: customers.id, name: customers.name, businessName: customers.businessName })
      .from(customers).orderBy(customers.name),
    getCustomerAccountingForActor(db, c.get("user")),
  ]);
  const expectedRevenue = Math.round(accounting.items.reduce((sum, item) => sum + item.contractedRevenue, 0) * 100);
  const expectedExpense = Math.round(accounting.items.reduce((sum, item) => sum + item.expectedExpense, 0) * 100);
  const clientReceived = items.filter((item) => item.scope === "client" && item.transactionType === "revenue")
    .reduce((sum, item) => sum + item.amountPaise, 0);
  const clientExpense = items.filter((item) => item.scope === "client" && item.transactionType === "expense")
    .reduce((sum, item) => sum + item.amountPaise, 0);
  const otherRevenue = items.filter((item) => item.scope === "other" && item.transactionType === "revenue")
    .reduce((sum, item) => sum + item.amountPaise, 0);
  const otherExpense = items.filter((item) => item.scope === "other" && item.transactionType === "expense")
    .reduce((sum, item) => sum + item.amountPaise, 0);
  const withdrawals = items.filter((item) => item.transactionType === "withdrawal")
    .reduce((sum, item) => sum + item.amountPaise, 0);
  return ok(c, {
    items: items.map((item) => ({
      ...item,
      employeeName: item.employeeId === "ACC" ? "ACC" : item.employeeName,
    })),
    employees: [...employees, { id: "ACC", name: "ACC" }],
    customers: customerRows,
    summary: {
      expectedRevenue,
      expectedExpense,
      clientReceived,
      clientExpense,
      outstanding: Math.max(0, expectedRevenue - clientReceived),
      otherRevenue,
      otherExpense,
      withdrawals,
      totalRevenue: clientReceived + otherRevenue,
      totalExpense: clientExpense + otherExpense,
      profit: (clientReceived + otherRevenue) - (clientExpense + otherExpense),
    },
  });
});

customersRoutes.post(transactionsPath, requireAuth, requireCsrf, manageExpenses, async (c) => {
  const input = await parseJson(c, z.object({
    transactionType: z.enum(["revenue", "expense", "withdrawal"]),
    scope: z.enum(["client", "other"]),
    customerId: z.uuid().nullable().optional(),
    amountPaise: z.int().positive().max(99999999999),
    occurredOn: z.iso.date(),
    note: z.string().trim().max(500).optional(),
    highlight: z.enum(["yellow", "green", "blue", "purple", "pink", "red"]).nullable().optional(),
    employeeId: z.string().trim().min(1).max(120),
  }));
  if (input.scope === "client" && !input.customerId) {
    return c.json({ error: { message: "Select a client." } }, 400);
  }
  if (input.scope === "other" && input.customerId) {
    return c.json({ error: { message: "Other transactions cannot be linked to a client." } }, 400);
  }
  const db = createDb(c.env.DB);
  if (input.employeeId !== "ACC") {
    const employee = await db.query.users.findFirst({
      columns: { id: true },
      where: (table, { and, eq }) => and(eq(table.id, input.employeeId), eq(table.isActive, true)),
    });
    if (!employee) return c.json({ error: { message: "Invalid employee." } }, 400);
  }
  const id = crypto.randomUUID();
  await db.insert(accountingTransactions).values({
    ...input,
    id,
    note: input.note ?? null,
    customerId: input.customerId ?? null,
    createdBy: c.get("user").id,
    createdAt: new Date().toISOString(),
  });
  return ok(c, { id }, 201);
});

customersRoutes.patch(transactionsPath + "/:id", requireAuth, requireCsrf, manageExpenses, async (c) => {
  const { id } = parseParams(c, idParamSchema);
  const input = await parseJson(c, z.object({
    transactionType: z.enum(["revenue", "expense", "withdrawal"]).optional(),
    scope: z.enum(["client", "other"]).optional(),
    customerId: z.uuid().nullable().optional(),
    amountPaise: z.int().positive().max(99999999999).optional(),
    occurredOn: z.iso.date().optional(),
    note: z.string().trim().max(500).nullable().optional(),
    highlight: z.enum(["yellow", "green", "blue", "purple", "pink", "red"]).nullable().optional(),
    employeeId: z.string().trim().min(1).max(120).optional(),
  }));
  const db = createDb(c.env.DB);
  const existing = await db.query.accountingTransactions.findFirst({ where: (table, { eq }) => eq(table.id, id) });
  if (!existing) return c.json({ error: { message: "Transaction not found." } }, 404);
  const next = { ...existing, ...input };
  if (next.scope === "client" && !next.customerId) return c.json({ error: { message: "Select a client." } }, 400);
  if (next.scope === "other") next.customerId = null;
  if (next.employeeId && next.employeeId !== "ACC") {
    const employee = await db.query.users.findFirst({
      columns: { id: true },
      where: (table, { and, eq }) => and(eq(table.id, next.employeeId), eq(table.isActive, true)),
    });
    if (!employee) return c.json({ error: { message: "Invalid employee." } }, 400);
  }
  await db.update(accountingTransactions).set(input).where(eq(accountingTransactions.id, id));
  return ok(c, { id });
});

customersRoutes.delete(transactionsPath + "/:id", requireAuth, requireCsrf, manageExpenses, async (c) => {
  const { id } = parseParams(c, idParamSchema);
  await createDb(c.env.DB).delete(accountingTransactions).where(eq(accountingTransactions.id, id));
  return ok(c, { id });
});

customersRoutes.get(
  "/renewals",
  requireAuth,
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  async (c) => {
    const query = parseQuery(c, listCustomerRenewalsQuerySchema);
    const db = createDb(c.env.DB);
    const result = await listCustomerRenewalsForActor(
      db,
      c.get("user"),
      query,
    );
    return ok(c, {
      items: result.items,
      counts: result.counts,
      pagination: buildPagination(query.page, query.pageSize, result.total),
    });
  },
);

customersRoutes.get(
  "/accounting",
  requireAuth,
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  async (c) => {
    const db = createDb(c.env.DB);
    const summary = await getCustomerAccountingForActor(db, c.get("user"));
    return ok(c, summary);
  },
);

customersRoutes.get(
  "/",
  requireAuth,
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  async (c) => {
    const query = parseQuery(c, listCustomersQuerySchema);
    const db = createDb(c.env.DB);
    const { items, total } = await listCustomersForActor(
      db,
      c.get("user"),
      query,
    );
    return paginated(
      c,
      items,
      buildPagination(query.page, query.pageSize, total),
    );
  },
);

customersRoutes.get(
  "/duplicates",
  requireAuth,
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  async (c) => {
    const query = parseQuery(c, duplicateCustomerQuerySchema);
    const db = createDb(c.env.DB);
    const duplicates = await checkDuplicateCustomersForActor(
      db,
      c.get("user"),
      query,
    );
    return ok(c, { duplicates });
  },
);

customersRoutes.post(
  "/",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_CREATE),
  async (c) => {
    const input = await parseJson(c, createCustomerSchema);
    const db = createDb(c.env.DB);
    const customer = await createCustomerForActor(
      db,
      c.get("user"),
      input,
      getClientIp(c),
    );
    return ok(c, { customer }, 201);
  },
);

customersRoutes.get(
  "/:id",
  requireAuth,
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const db = createDb(c.env.DB);
    const customer = await getCustomerForActor(db, c.get("user"), id);
    return ok(c, { customer });
  },
);

customersRoutes.patch(
  "/:id",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_UPDATE),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const input = await parseJson(c, updateCustomerSchema);
    const db = createDb(c.env.DB);
    const customer = await updateCustomerForActor(
      db,
      c.get("user"),
      id,
      input,
      getClientIp(c),
    );
    return ok(c, { customer });
  },
);

customersRoutes.delete(
  "/:id/permanent",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_DELETE),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const db = createDb(c.env.DB);
    await deleteCustomerPermanentlyForActor(
      db,
      c.get("user"),
      id,
      getClientIp(c),
    );
    return ok(c, { deleted: true });
  },
);

customersRoutes.post(
  "/:id/archive",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_ARCHIVE),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const db = createDb(c.env.DB);
    const customer = await archiveCustomerForActor(
      db,
      c.get("user"),
      id,
      getClientIp(c),
    );
    return ok(c, { customer });
  },
);

customersRoutes.post(
  "/:id/restore",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_ARCHIVE),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const db = createDb(c.env.DB);
    const customer = await restoreCustomerForActor(
      db,
      c.get("user"),
      id,
      getClientIp(c),
    );
    return ok(c, { customer });
  },
);

customersRoutes.get(
  "/:id/contacts",
  requireAuth,
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const db = createDb(c.env.DB);
    const customer = await getCustomerForActor(db, c.get("user"), id);
    return ok(c, { contacts: customer.contacts });
  },
);

customersRoutes.post(
  "/:id/contacts",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_CONTACTS),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const input = await parseJson(c, createCustomerContactSchema);
    const db = createDb(c.env.DB);
    const contact = await addCustomerContactForActor(
      db,
      c.get("user"),
      id,
      input,
      getClientIp(c),
    );
    return ok(c, { contact }, 201);
  },
);

customersRoutes.patch(
  "/:id/contacts/:contactId",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_CONTACTS),
  async (c) => {
    const { id, contactId } = parseParams(c, contactParamsSchema);
    const input = await parseJson(c, updateCustomerContactSchema);
    const db = createDb(c.env.DB);
    const contact = await updateCustomerContactForActor(
      db,
      c.get("user"),
      id,
      contactId,
      input,
      getClientIp(c),
    );
    return ok(c, { contact });
  },
);

customersRoutes.delete(
  "/:id/contacts/:contactId",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_CONTACTS),
  async (c) => {
    const { id, contactId } = parseParams(c, contactParamsSchema);
    const db = createDb(c.env.DB);
    await removeCustomerContactForActor(
      db,
      c.get("user"),
      id,
      contactId,
      getClientIp(c),
    );
    return ok(c, { removed: true });
  },
);

customersRoutes.get(
  "/:id/activities",
  requireAuth,
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const query = parseQuery(c, listCustomerActivitiesQuerySchema);
    const db = createDb(c.env.DB);
    const { items, total } = await listCustomerActivitiesForActor(
      db,
      c.get("user"),
      id,
      query,
    );
    return paginated(
      c,
      items,
      buildPagination(query.page, query.pageSize, total),
    );
  },
);

customersRoutes.post(
  "/:id/services",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_UPDATE),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const input = await parseJson(c, createCustomerServiceSchema);
    const db = createDb(c.env.DB);
    const service = await addCustomerServiceForActor(
      db,
      c.get("user"),
      id,
      input,
      getClientIp(c),
    );
    return ok(c, { service }, 201);
  },
);

customersRoutes.get(
  "/:id/accounting-entries",
  requireAuth,
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const db = createDb(c.env.DB);
    const entries = await listCustomerAccountingEntriesForActor(
      db,
      c.get("user"),
      id,
    );
    return ok(c, { entries });
  },
);

customersRoutes.post(
  "/:id/accounting-entries",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_UPDATE),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const input = await parseJson(c, createCustomerAccountingEntrySchema);
    const db = createDb(c.env.DB);
    const entry = await addCustomerAccountingEntryForActor(
      db,
      c.get("user"),
      id,
      input,
      getClientIp(c),
    );
    return ok(c, { entry }, 201);
  },
);

customersRoutes.delete(
  "/:id/accounting-entries/:entryId",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_UPDATE),
  async (c) => {
    const { id, entryId } = parseParams(c, accountingEntryParamsSchema);
    const db = createDb(c.env.DB);
    await removeCustomerAccountingEntryForActor(
      db,
      c.get("user"),
      id,
      entryId,
      getClientIp(c),
    );
    return ok(c, { removed: true });
  },
);

customersRoutes.post(
  "/:id/activities",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_NOTES),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const input = await parseJson(c, createCustomerActivitySchema);
    const db = createDb(c.env.DB);
    const activity = await addCustomerActivityForActor(
      db,
      c.get("user"),
      id,
      input,
      getClientIp(c),
    );
    return ok(c, { activity }, 201);
  },
);

customersRoutes.post(
  "/:id/notes",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_NOTES),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const input = await parseJson(c, createCustomerNoteSchema);
    const db = createDb(c.env.DB);
    const activity = await addCustomerNoteForActor(
      db,
      c.get("user"),
      id,
      input,
      getClientIp(c),
    );
    return ok(c, { note: activity }, 201);
  },
);

customersRoutes.get(
  "/:id/leads",
  requireAuth,
  requirePermission(PERMISSIONS.CUSTOMERS_READ),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const db = createDb(c.env.DB);
    const customer = await getCustomerForActor(db, c.get("user"), id);
    return ok(c, { leads: customer.leads });
  },
);

customersRoutes.post(
  "/:id/leads",
  requireAuth,
  requireCsrf,
  requirePermission(PERMISSIONS.CUSTOMERS_LINK_LEADS),
  async (c) => {
    const { id } = parseParams(c, idParamSchema);
    const input = await parseJson(c, linkCustomerLeadSchema);
    const db = createDb(c.env.DB);
    const result = await linkLeadToCustomerForActor(
      db,
      c.get("user"),
      id,
      input,
      getClientIp(c),
    );
    return ok(c, result, result.alreadyLinked ? 200 : 201);
  },
);
