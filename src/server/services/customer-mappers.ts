import type { Role } from "../../shared/types/roles";
import type {
  AccountingClientDto,
  CustomerAccountingEntryDto,
  CustomerActivityDto,
  CustomerContactDto,
  CustomerDetailDto,
  CustomerDto,
  CustomerFinancialSummaryDto,
  CustomerLeadDto,
  CustomerListItemDto,
  CustomerRenewalDto,
  CustomerServiceDto,
  CustomerUserSummary,
  DuplicateCustomerDto,
  CustomerDuplicateMatch,
} from "../../shared/types/customers";
import type {
  CustomerActivityWithUser,
  CustomerLeadWithUser,
  CustomerWithRelations,
} from "../db/queries/customers.queries";
import type {
  CustomerAccountingEntryTotals,
  CustomerAccountingEntryWithUser,
} from "../db/queries/customer-accounting-entries.queries";
import type {
  CustomerFinancialRow,
  RenewalWithCustomer,
} from "../db/queries/customer-services.queries";
import type {
  CustomerContactRow,
  CustomerActivityRow,
  CustomerAccountingEntryRow,
  CustomerRow,
  CustomerServiceRow,
} from "../db/schema";

function toUserSummary(
  user:
    | {
        id: string | null;
        fullName: string | null;
        email: string | null;
        role: string | null;
      }
    | null
    | undefined,
): CustomerUserSummary | null {
  if (!user?.id) {
    return null;
  }
  return {
    id: user.id,
    fullName: user.fullName ?? "",
    email: user.email ?? "",
    role: (user.role ?? "employee") as Role,
  };
}

/** Prefer an explicit profit; otherwise derive it from revenue minus expense. */
export function deriveProfit(
  revenue: number | null,
  expense: number | null,
  profit: number | null,
): number | null {
  if (profit !== null) {
    return profit;
  }
  if (revenue !== null || expense !== null) {
    return (revenue ?? 0) - (expense ?? 0);
  }
  return null;
}

/** Aggregate a customer's service financials and manually recorded entries. */
export function summarizeCustomerFinancials(
  customer: CustomerRow,
  services: CustomerServiceRow[],
  entries: CustomerAccountingEntryRow[] = [],
): CustomerFinancialSummaryDto {
  const hasServiceFinancials = services.some(
    (service) =>
      service.totalCost !== null ||
      service.expense !== null ||
      service.profit !== null,
  );
  const base: CustomerFinancialSummaryDto = hasServiceFinancials
    ? services.reduce<CustomerFinancialSummaryDto>(
        (totals, service) => {
          totals.revenue += service.totalCost ?? 0;
          totals.expense += service.expense ?? 0;
          totals.profit +=
            deriveProfit(service.totalCost, service.expense, service.profit) ?? 0;
          totals.serviceCount += 1;
          return totals;
        },
        {
          revenue: 0,
          expense: 0,
          profit: 0,
          serviceCount: 0,
          entryCount: 0,
          source: "services",
        },
      )
    : {
        revenue: customer.totalCost ?? 0,
        expense: customer.expense ?? 0,
        profit:
          deriveProfit(customer.totalCost, customer.expense, customer.profit) ?? 0,
        serviceCount: 0,
        entryCount: 0,
        source: "customer",
      };

  const manualRevenue = entries.reduce(
    (sum, entry) =>
      entry.entryType === "revenue" ? sum + entry.amount : sum,
    0,
  );
  const manualExpense = entries.reduce(
    (sum, entry) =>
      entry.entryType === "expense" ? sum + entry.amount : sum,
    0,
  );

  return {
    ...base,
    revenue: base.revenue + manualRevenue,
    expense: base.expense + manualExpense,
    // Manual entries always adjust profit, even when a service profit was
    // entered explicitly rather than derived.
    profit: base.profit + manualRevenue - manualExpense,
    entryCount: entries.length,
  };
}

export function toAccountingClientDto(
  row: CustomerFinancialRow,
  manual: CustomerAccountingEntryTotals | undefined,
): AccountingClientDto {
  const { customer } = row;
  const manualRevenue = manual?.revenue ?? 0;
  const manualExpense = manual?.expense ?? 0;
  return {
    customerId: customer.id,
    customerNumber: customer.customerNumber,
    customerName: customer.name,
    businessName: customer.businessName,
    status: customer.status,
    revenue: row.revenue + manualRevenue,
    expense: row.expense + manualExpense,
    profit: row.profit + manualRevenue - manualExpense,
    serviceCount: row.serviceCount,
    entryCount: manual?.entryCount ?? 0,
  };
}

export function toCustomerAccountingEntryDto(
  row: CustomerAccountingEntryWithUser,
): CustomerAccountingEntryDto {
  return {
    id: row.entry.id,
    customerId: row.entry.customerId,
    entryType: row.entry.entryType,
    amount: row.entry.amount,
    occurredOn: row.entry.occurredOn,
    note: row.entry.note,
    createdBy: row.entry.createdBy,
    createdByName: row.user?.fullName ?? null,
    createdAt: row.entry.createdAt,
    updatedAt: row.entry.updatedAt,
  };
}

export function toAccountingEntryDtoFromRow(
  entry: CustomerAccountingEntryRow,
): CustomerAccountingEntryDto {
  return {
    id: entry.id,
    customerId: entry.customerId,
    entryType: entry.entryType,
    amount: entry.amount,
    occurredOn: entry.occurredOn,
    note: entry.note,
    createdBy: entry.createdBy,
    createdByName: null,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

export function toCustomerDto(row: CustomerWithRelations): CustomerDto {
  const { customer } = row;
  const assigned = toUserSummary(row.assignedUser);
  const createdBy = toUserSummary(row.createdByUser);

  return {
    id: customer.id,
    customerNumber: customer.customerNumber,
    type: customer.type,
    name: customer.name,
    businessName: customer.businessName,
    phone: customer.phone,
    email: customer.email,
    website: customer.website,
    industry: customer.industry,
    addressLine1: customer.addressLine1,
    addressLine2: customer.addressLine2,
    city: customer.city,
    district: customer.district,
    state: customer.state,
    postalCode: customer.postalCode,
    country: customer.country,
    gstin: customer.gstin,
    notes: customer.notes,
    source: customer.source,
    serviceName: customer.serviceName,
    serviceCategory: customer.serviceCategory,
    totalCost: customer.totalCost,
    expense: customer.expense,
    profit: deriveProfit(customer.totalCost, customer.expense, customer.profit),
    serviceDeliveredOn: customer.serviceDeliveredOn,
    renewalOn: customer.renewalOn,
    renewalReminderSentAt: customer.renewalReminderSentAt,
    status: customer.status,
    archivedAt: customer.archivedAt,
    assignedTo: customer.assignedTo,
    assignedToName: assigned?.fullName ?? null,
    assignedToUser: assigned,
    createdBy: customer.createdBy,
    createdByName: createdBy?.fullName ?? null,
    createdByUser: createdBy,
    createdAt: customer.createdAt,
    updatedAt: customer.updatedAt,
  };
}

export function toCustomerContactDto(
  contact: CustomerContactRow,
): CustomerContactDto {
  return {
    id: contact.id,
    customerId: contact.customerId,
    fullName: contact.fullName,
    jobTitle: contact.jobTitle,
    phone: contact.phone,
    email: contact.email,
    isPrimary: contact.isPrimary,
    notes: contact.notes,
    createdBy: contact.createdBy,
    createdByName: null,
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
  };
}

export function toCustomerServiceDto(
  service: CustomerServiceRow,
): CustomerServiceDto {
  return {
    id: service.id,
    customerId: service.customerId,
    serviceName: service.serviceName,
    serviceCategory: service.serviceCategory,
    totalCost: service.totalCost,
    expense: service.expense,
    profit: deriveProfit(service.totalCost, service.expense, service.profit),
    serviceDeliveredOn: service.serviceDeliveredOn,
    renewalOn: service.renewalOn,
    renewalReminderFor: service.renewalReminderFor,
    renewalReminderSentAt: service.renewalReminderSentAt,
    renewalReminderAttemptedAt: service.renewalReminderAttemptedAt,
    renewalReminderError: service.renewalReminderError,
    createdAt: service.createdAt,
    updatedAt: service.updatedAt,
  };
}

export function toCustomerRenewalDto(
  row: RenewalWithCustomer,
  todayKey: string,
): CustomerRenewalDto {
  const service = row.service;
  const renewalOn = service.renewalOn;
  if (!renewalOn) {
    throw new Error("Cannot map a customer service without a renewal date.");
  }
  const daysUntilRenewal = Math.round(
    (Date.parse(`${renewalOn}T00:00:00.000Z`) -
      Date.parse(`${todayKey}T00:00:00.000Z`)) /
      (24 * 60 * 60 * 1000),
  );
  const reminderStatus =
    service.renewalReminderFor === renewalOn &&
    service.renewalReminderSentAt
      ? "sent"
      : service.renewalReminderError
        ? "failed"
        : "pending";

  return {
    serviceId: service.id,
    customerId: row.customer.id,
    customerNumber: row.customer.customerNumber,
    customerName: row.customer.name,
    businessName: row.customer.businessName,
    customerStatus: row.customer.status,
    customerPhone: row.customer.phone,
    customerEmail: row.customer.email,
    assignedToName: row.assignedUser?.fullName ?? null,
    serviceName: service.serviceName,
    serviceCategory: service.serviceCategory,
    totalCost: service.totalCost,
    expense: service.expense,
    profit: deriveProfit(service.totalCost, service.expense, service.profit),
    renewalOn,
    daysUntilRenewal,
    status:
      daysUntilRenewal < 0
        ? "overdue"
        : daysUntilRenewal <= 7
          ? "due_soon"
          : "upcoming",
    reminderStatus,
    reminderSentAt: service.renewalReminderSentAt,
    reminderError: service.renewalReminderError,
  };
}

export function toCustomerListItemDto(
  row: CustomerWithRelations,
  contacts: CustomerContactRow[],
): CustomerListItemDto {
  const primary = contacts.find((contact) => contact.isPrimary) ?? null;
  return {
    ...toCustomerDto(row),
    primaryContact: primary ? toCustomerContactDto(primary) : null,
    contactCount: Number(row.contactCount ?? 0),
    enquiryCount: Number(row.enquiryCount ?? 0),
    wonCount: Number(row.wonCount ?? 0),
    lastActivityAt: row.lastActivityAt,
  };
}

export function toCustomerLeadDto(row: CustomerLeadWithUser): CustomerLeadDto {
  const assigned = toUserSummary(row.assignedUser);
  return {
    id: row.lead.id,
    leadNumber: row.lead.leadNumber,
    name: row.lead.name,
    phone: row.lead.phone,
    email: row.lead.email,
    businessName: row.lead.businessName,
    serviceInterest: row.lead.serviceInterest,
    source: row.lead.source,
    pipelineStage: row.lead.pipelineStage,
    lostReason: row.lead.lostReason,
    estimatedValue: row.lead.estimatedValue,
    assignedTo: row.lead.assignedTo,
    assignedToName: assigned?.fullName ?? null,
    convertedAt: row.lead.convertedAt,
    convertedToCustomerAt: row.lead.convertedToCustomerAt,
    createdAt: row.lead.createdAt,
    updatedAt: row.lead.updatedAt,
    deletedAt: row.lead.deletedAt,
  };
}

export function toCustomerDetailDto(options: {
  row: CustomerWithRelations;
  contacts: CustomerContactRow[];
  services: CustomerServiceRow[];
  accountingEntries: CustomerAccountingEntryWithUser[];
  leads: CustomerLeadWithUser[];
  stats: { leadCount: number; wonLeadCount: number; openLeadCount: number };
}): CustomerDetailDto {
  const contacts = options.contacts.map(toCustomerContactDto);
  return {
    ...toCustomerDto(options.row),
    contacts,
    primaryContact:
      contacts.find((contact) => contact.isPrimary) ?? null,
    services: options.services.map(toCustomerServiceDto),
    accountingEntries: options.accountingEntries.map(
      toCustomerAccountingEntryDto,
    ),
    leads: options.leads.map(toCustomerLeadDto),
    stats: {
      ...options.stats,
      contactCount: contacts.length,
    },
    financials: summarizeCustomerFinancials(
      options.row.customer,
      options.services,
      options.accountingEntries.map((row) => row.entry),
    ),
    lastActivityAt: options.row.lastActivityAt,
  };
}

function parseMetadata(value: string | null): Record<string, unknown> | null {
  if (!value) {
    return null;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function toCustomerActivityDto(
  row: CustomerActivityWithUser,
): CustomerActivityDto {
  return {
    id: row.activity.id,
    customerId: row.activity.customerId,
    userId: row.activity.userId,
    userName: row.user?.fullName ?? null,
    activityType: row.activity.activityType,
    title: row.activity.title,
    description: row.activity.description,
    metadata: parseMetadata(row.activity.metadata),
    leadId: row.activity.leadId,
    contactId: row.activity.contactId,
    createdAt: row.activity.createdAt,
  };
}

export function toCustomerActivityDtoFromRow(
  activity: CustomerActivityRow,
  userName: string | null,
): CustomerActivityDto {
  return {
    id: activity.id,
    customerId: activity.customerId,
    userId: activity.userId,
    userName,
    activityType: activity.activityType,
    title: activity.title,
    description: activity.description,
    metadata: parseMetadata(activity.metadata),
    leadId: activity.leadId,
    contactId: activity.contactId,
    createdAt: activity.createdAt,
  };
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : "••••";
}

export function toDuplicateCustomerDto(
  row: CustomerWithRelations,
  matchedOn: CustomerDuplicateMatch[],
  canView: boolean,
): DuplicateCustomerDto {
  if (!canView) {
    return {
      id: row.customer.id,
      customerNumber: row.customer.customerNumber,
      name: "Restricted customer",
      businessName: null,
      phone: maskPhone(row.customer.phone),
      email: null,
      type: row.customer.type,
      status: row.customer.status,
      assignedToName: null,
      createdAt: row.customer.createdAt,
      canView: false,
      matchedOn,
    };
  }

  return {
    id: row.customer.id,
    customerNumber: row.customer.customerNumber,
    name: row.customer.name,
    businessName: row.customer.businessName,
    phone: row.customer.phone,
    email: row.customer.email,
    type: row.customer.type,
    status: row.customer.status,
    assignedToName: row.assignedUser?.fullName ?? null,
    createdAt: row.customer.createdAt,
    canView,
    matchedOn,
  };
}
