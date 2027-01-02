import type {
  CustomerAccountingEntryType,
  CustomerActivityType,
  CustomerServiceCategory,
  CustomerStatus,
  CustomerType,
  ManualCustomerActivityType,
} from "../constants/customers";
import type { PipelineStage } from "../constants/leads";
import type { Role } from "./roles";

export interface CustomerUserSummary {
  id: string;
  fullName: string;
  email: string;
  role: Role;
}

export interface CustomerContactDto {
  id: string;
  customerId: string;
  fullName: string;
  jobTitle: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  notes: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerServiceDto {
  id: string;
  customerId: string;
  serviceName: string;
  serviceCategory: CustomerServiceCategory | null;
  /** Amount charged to the client (revenue), in INR. */
  totalCost: number | null;
  /** Direct expense of delivering the service, in INR. */
  expense: number | null;
  profit: number | null;
  serviceDeliveredOn: string | null;
  renewalOn: string | null;
  renewalReminderFor: string | null;
  renewalReminderSentAt: string | null;
  renewalReminderAttemptedAt: string | null;
  renewalReminderError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerServiceInput {
  serviceName: string;
  serviceCategory?: CustomerServiceCategory;
  totalCost?: number;
  expense?: number;
  serviceDeliveredOn?: string;
  renewalOn?: string;
}

export interface CustomerServiceUpdateInput {
  serviceName?: string;
  serviceCategory?: CustomerServiceCategory | null;
  totalCost?: number | null;
  expense?: number | null;
  serviceDeliveredOn?: string | null;
  renewalOn?: string | null;
}

export interface CustomerAccountingEntryDto {
  id: string;
  customerId: string;
  entryType: CustomerAccountingEntryType;
  amount: number;
  /** Date the revenue was received or the expense was paid, YYYY-MM-DD. */
  occurredOn: string;
  note: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAccountingEntryInput {
  entryType: CustomerAccountingEntryType;
  amount: number;
  occurredOn: string;
  note?: string;
}

export type RenewalFilter =
  | "all"
  | "overdue"
  | "due_soon"
  | "upcoming"
  | "next_30";

export type RenewalStatus = "overdue" | "due_soon" | "upcoming";

export type RenewalReminderStatus = "sent" | "pending" | "failed";

export interface CustomerRenewalDto {
  serviceId: string;
  customerId: string;
  customerNumber: string;
  customerName: string;
  businessName: string | null;
  customerStatus: CustomerStatus;
  customerPhone: string;
  customerEmail: string | null;
  assignedToName: string | null;
  serviceName: string;
  serviceCategory: CustomerServiceCategory | null;
  totalCost: number | null;
  expense: number | null;
  profit: number | null;
  renewalOn: string;
  daysUntilRenewal: number;
  status: RenewalStatus;
  reminderStatus: RenewalReminderStatus;
  reminderSentAt: string | null;
  reminderError: string | null;
}

export interface CustomerRenewalCounts {
  overdue: number;
  dueSoon: number;
  upcoming: number;
  total: number;
}

export interface CustomerRenewalListDto {
  items: CustomerRenewalDto[];
  counts: CustomerRenewalCounts;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface CustomerDto {
  id: string;
  customerNumber: string;
  type: CustomerType;
  name: string;
  businessName: string | null;
  phone: string;
  email: string | null;
  website: string | null;
  industry: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  district: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  gstin: string | null;
  notes: string | null;
  tags: import("../constants/customers").CustomerTag[];
  source: string | null;
  serviceName: string | null;
  serviceCategory: CustomerServiceCategory | null;
  totalCost: number | null;
  expense: number | null;
  profit: number | null;
  serviceDeliveredOn: string | null;
  renewalOn: string | null;
  renewalReminderSentAt: string | null;
  status: CustomerStatus;
  archivedAt: string | null;
  assignedTo: string | null;
  assignedToName: string | null;
  assignedToUser: CustomerUserSummary | null;
  createdBy: string | null;
  createdByName: string | null;
  createdByUser: CustomerUserSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerListItemDto extends CustomerDto {
  primaryContact: CustomerContactDto | null;
  contactCount: number;
  enquiryCount: number;
  wonCount: number;
  lastActivityAt: string | null;
}

export interface CustomerLeadDto {
  id: string;
  leadNumber: string;
  name: string;
  phone: string;
  email: string | null;
  businessName: string | null;
  serviceInterest: string | null;
  source: string | null;
  pipelineStage: PipelineStage;
  lostReason: string | null;
  estimatedValue: number | null;
  assignedTo: string | null;
  assignedToName: string | null;
  convertedAt: string | null;
  convertedToCustomerAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface CustomerActivityDto {
  id: string;
  customerId: string;
  userId: string | null;
  userName: string | null;
  activityType: CustomerActivityType;
  title: string;
  description: string | null;
  metadata: Record<string, unknown> | null;
  leadId: string | null;
  contactId: string | null;
  createdAt: string;
}

export interface CustomerSummaryCounts {
  leadCount: number;
  wonLeadCount: number;
  openLeadCount: number;
  contactCount: number;
}

/** Revenue, expense and profit totals for a single customer. */
export interface CustomerFinancialSummaryDto {
  revenue: number;
  /** Amount due under customer/service terms, not cash received. */
  contractedRevenue: number;
  expectedExpense: number;
  /** Revenue entries actually received from the customer. */
  received: number;
  /** Contracted revenue still outstanding. */
  outstanding: number;
  expense: number;
  profit: number;
  serviceCount: number;
  /** Number of manually recorded revenue/expense entries included above. */
  entryCount: number;
  /** Where the base amounts came from: service history or the legacy row. */
  source: "services" | "customer";
}

export interface CustomerDetailDto extends CustomerDto {
  contacts: CustomerContactDto[];
  primaryContact: CustomerContactDto | null;
  leads: CustomerLeadDto[];
  services: CustomerServiceDto[];
  accountingEntries: CustomerAccountingEntryDto[];
  stats: CustomerSummaryCounts;
  financials: CustomerFinancialSummaryDto;
  lastActivityAt: string | null;
}

/** One row in the client-by-client accounting report. */
export interface AccountingClientDto {
  customerId: string;
  customerNumber: string;
  customerName: string;
  businessName: string | null;
  status: CustomerStatus;
  createdAt: string;
  revenue: number;
  contractedRevenue: number;
  expectedExpense: number;
  received: number;
  outstanding: number;
  expense: number;
  profit: number;
  serviceCount: number;
  entryCount: number;
}

export interface AccountingSummaryDto {
  items: AccountingClientDto[];
  totals: {
    clients: number;
    revenue: number;
    contractedRevenue: number;
    received: number;
    outstanding: number;
    expense: number;
    profit: number;
  };
  generatedAt: string;
}

export type CustomerDuplicateMatch = "phone" | "email" | "business_name";

export interface DuplicateCustomerDto {
  id: string;
  customerNumber: string;
  name: string;
  businessName: string | null;
  phone: string;
  email: string | null;
  type: CustomerType;
  status: CustomerStatus;
  assignedToName: string | null;
  createdAt: string;
  canView: boolean;
  matchedOn: CustomerDuplicateMatch[];
}

export interface CustomerDashboardCounts {
  total: number;
  active: number;
  inactive: number;
  archived: number;
  newThisMonth: number;
  business: number;
  individual: number;
}

export interface CustomerMonthlyGrowthRow {
  month: string;
  label: string;
  count: number;
}

export interface CustomerDashboardStatsDto {
  scope: "organization" | "personal";
  counts: CustomerDashboardCounts;
  monthlyGrowth: CustomerMonthlyGrowthRow[];
  recentCustomers: CustomerListItemDto[];
  recentActivity: CustomerActivityDto[];
  generatedAt: string;
}

export interface CustomerManualActivityInput {
  activityType: ManualCustomerActivityType;
  title: string;
  description?: string;
  occurredAt?: string;
}

export interface CustomerNoteInput {
  note: string;
}

export interface CustomerLeadLinkInput {
  leadId: string;
}

export interface ConvertLeadCustomerInput {
  type?: CustomerType;
  name?: string;
  businessName?: string;
  phone?: string;
  email?: string;
  website?: string;
  industry?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  district?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  gstin?: string;
  notes?: string;
  source?: string;
  serviceName?: string;
  serviceCategory?: CustomerServiceCategory;
  totalCost?: number;
  expense?: number;
  serviceDeliveredOn?: string;
  renewalOn?: string;
  assignedTo?: string;
}

export interface ConvertLeadInput {
  /**
   * "link" attaches the won lead to an existing customer. "create" requires an
   * explicit confirmation so the server never creates a customer implicitly.
   */
  mode: "link" | "create";
  customerId?: string;
  confirmCreate?: boolean;
  allowDuplicate?: boolean;
  customer?: ConvertLeadCustomerInput;
}

export interface ConvertLeadResultDto {
  customer: CustomerDetailDto;
  leadId: string;
  alreadyLinked: boolean;
}
