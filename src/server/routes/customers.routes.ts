import { Hono } from "hono";
import { desc, eq } from "drizzle-orm";
import { employeeFunding, otherExpenses, users } from "../db/schema";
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

const expensesPath = "/accounting/expenses";
const fundingPath = "/accounting/funding";
const manageExpenses = requirePermission(PERMISSIONS.MANAGE_EXPENSES);

customersRoutes.get(fundingPath, requireAuth, manageExpenses, async (c) => {
  const db = createDb(c.env.DB);
  const [items, employees] = await Promise.all([
    db.select({
      id: employeeFunding.id,
      employeeId: employeeFunding.employeeId,
      employeeName: users.fullName,
      amount: employeeFunding.amount,
      fundedOn: employeeFunding.fundedOn,
      note: employeeFunding.note,
    }).from(employeeFunding)
      .innerJoin(users, eq(employeeFunding.employeeId, users.id))
      .orderBy(desc(employeeFunding.fundedOn), desc(employeeFunding.createdAt)),
    db.select({ id: users.id, name: users.fullName })
      .from(users)
      .where(eq(users.isActive, true))
      .orderBy(users.fullName),
  ]);
  return ok(c, { items, employees });
});

customersRoutes.post(fundingPath, requireAuth, requireCsrf, manageExpenses, async (c) => {
  const input = await parseJson(c, z.object({
    employeeId: z.uuid("Invalid employee identifier."),
    amount: z.number().positive().max(999999999.99),
    fundedOn: z.iso.date(),
    note: z.string().trim().max(500).optional(),
  }));
  const db = createDb(c.env.DB);
  const employee = await db.query.users.findFirst({
    columns: { id: true },
    where: (table, { and, eq }) => and(eq(table.id, input.employeeId), eq(table.isActive, true)),
  });
  if (!employee) {
    return c.json({ error: { message: "Invalid employee." } }, 400);
  }
  const id = crypto.randomUUID();
  await db.insert(employeeFunding).values({
    ...input,
    id,
    createdBy: c.get("user").id,
    createdAt: new Date().toISOString(),
  });
  return ok(c, { id }, 201);
});

customersRoutes.delete(fundingPath + "/:id", requireAuth, requireCsrf, manageExpenses, async (c) => {
  const { id } = parseParams(c, idParamSchema);
  await createDb(c.env.DB).delete(employeeFunding).where(eq(employeeFunding.id, id));
  return ok(c, { id });
});

customersRoutes.get(expensesPath, requireAuth, manageExpenses, async (c) => {
  const db = createDb(c.env.DB);
  const [summary, expenses, employeeRows] = await Promise.all([
    getCustomerAccountingForActor(db, c.get("user")),
    db.select({
      id: otherExpenses.id,
      description: otherExpenses.description,
      spentOn: otherExpenses.spentOn,
      amountPaise: otherExpenses.amountPaise,
      employeeId: otherExpenses.employeeId,
      employeeName: users.fullName,
    }).from(otherExpenses)
      .leftJoin(users, eq(otherExpenses.employeeId, users.id))
      .orderBy(desc(otherExpenses.spentOn), desc(otherExpenses.createdAt)),
    db.select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(eq(users.isActive, true))
      .orderBy(users.fullName),
  ]);
  const employees = [
    ...employeeRows.map((employee) => ({ id: employee.id, name: employee.fullName })),
    { id: "ACC", name: "ACC" },
  ];
  return ok(c, {
    clientProfit: summary.totals.profit,
    expenses: expenses.map((expense) => ({
      ...expense,
      employeeName: expense.employeeId === "ACC" ? "ACC" : expense.employeeName,
    })),
    employees,
  });
});

customersRoutes.post(expensesPath, requireAuth, requireCsrf, manageExpenses, async (c) => {
  const input = await parseJson(c, z.object({
    description: z.string().trim().min(1).max(160),
    spentOn: z.iso.date(),
    amountPaise: z.int().positive().max(99999999999),
    employeeId: z.string().trim().min(1).max(120),
  }));
  const db = createDb(c.env.DB);
  if (input.employeeId !== "ACC") {
    const employee = await db.query.users.findFirst({
      columns: { id: true },
      where: (table, { and, eq }) => and(eq(table.id, input.employeeId), eq(table.isActive, true)),
    });
    if (!employee) {
      return c.json({ error: { message: "Invalid employee." } }, 400);
    }
  }
  const id = crypto.randomUUID();
  await db.insert(otherExpenses).values({
    ...input, id, createdBy: c.get("user").id, createdAt: new Date().toISOString(),
  });
  return ok(c, { id }, 201);
});

customersRoutes.patch(expensesPath + "/:id", requireAuth, requireCsrf, manageExpenses, async (c) => {
  const { id } = parseParams(c, idParamSchema);
  const input = await parseJson(c, z.object({
    employeeId: z.string().trim().min(1).max(120),
  }));
  const db = createDb(c.env.DB);
  if (input.employeeId !== "ACC") {
    const employee = await db.query.users.findFirst({
      columns: { id: true },
      where: (table, { and, eq }) => and(eq(table.id, input.employeeId), eq(table.isActive, true)),
    });
    if (!employee) {
      return c.json({ error: { message: "Invalid employee." } }, 400);
    }
  }
  await db.update(otherExpenses)
    .set({ employeeId: input.employeeId })
    .where(eq(otherExpenses.id, id));
  return ok(c, { id });
});

customersRoutes.delete(expensesPath + "/:id", requireAuth, requireCsrf, manageExpenses, async (c) => {
  const { id } = parseParams(c, idParamSchema);
  await createDb(c.env.DB).delete(otherExpenses).where(eq(otherExpenses.id, id));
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
