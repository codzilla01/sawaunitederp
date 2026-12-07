import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * SAWA UNITED GROUP — منظومة إدارة النشاط والتعاقدات
 * القطاعات: الأغذية / السيارات / العقارات / البترول
 */

export const teamMembers = pgTable("team_members", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  email: text("email"),
  phone: text("phone"),
  sector: text("sector"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const clients = pgTable(
  "clients",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    legalName: text("legal_name"),
    kind: text("kind").notNull().default("company"), // company | individual | retailer | distributor | government | partner
    sector: text("sector").notNull().default("food"), // food | automotive | real_estate | petroleum
    country: text("country").notNull().default("مصر"),
    city: text("city"),
    address: text("address"),
    phone: text("phone"),
    whatsapp: text("whatsapp"),
    email: text("email"),
    website: text("website"),
    taxNumber: text("tax_number"),
    commercialRegister: text("commercial_register"),
    status: text("status").notNull().default("active"), // prospect | active | paused | blocked
    grade: text("grade").notNull().default("B"), // A | B | C
    source: text("source").notNull().default("direct"),
    ownerId: integer("owner_id").references(() => teamMembers.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("clients_name_sector_idx").on(t.name, t.sector)],
);

export const contracts = pgTable(
  "contracts",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    sector: text("sector").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").notNull().default("draft"), // draft | pending_approval | active | on_hold | expired | terminated
    currency: text("currency").notNull().default("EGP"),
    totalValue: numeric("total_value", { precision: 16, scale: 2 }).notNull().default("0"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    signedDate: date("signed_date"),
    autoRenew: boolean("auto_renew").notNull().default(false),
    noticeDays: integer("notice_days").notNull().default(30),
    paymentTerms: text("payment_terms").notNull().default("monthly"), // upfront | monthly | quarterly | semiannual | annual | milestone
    installments: integer("installments").notNull().default(1),
    priority: text("priority").notNull().default("normal"), // low | normal | high | urgent
    ownerId: integer("owner_id").references(() => teamMembers.id, { onDelete: "set null" }),
    documentUrl: text("document_url"),
    // المراجعة القانونية والامتثال
    legalStatus: text("legal_status").notNull().default("pending_review"), // pending_review | approved | needs_revision | not_required
    legalNotes: text("legal_notes"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at"),
    compliance: text("compliance").notNull().default(""),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("contracts_code_idx").on(t.code),
    index("contracts_client_idx").on(t.clientId),
    index("contracts_status_idx").on(t.status),
    index("contracts_end_date_idx").on(t.endDate),
  ],
);

export const contractPayments = pgTable(
  "contract_payments",
  {
    id: serial("id").primaryKey(),
    contractId: integer("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    label: text("label").notNull().default("دفعة"),
    dueDate: date("due_date").notNull(),
    amount: numeric("amount", { precision: 16, scale: 2 }).notNull().default("0"),
    currency: text("currency").notNull().default("EGP"),
    status: text("status").notNull().default("pending"), // pending | paid | partial | overdue | cancelled
    paidAmount: numeric("paid_amount", { precision: 16, scale: 2 }).notNull().default("0"),
    paidDate: date("paid_date"),
    method: text("method"), // cash | bank_transfer | cheque | wallet | card
    reference: text("reference"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("payments_contract_idx").on(t.contractId),
    index("payments_due_status_idx").on(t.dueDate, t.status),
  ],
);

export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  company: text("company"),
  phone: text("phone"),
  whatsapp: text("whatsapp"),
  email: text("email"),
  sector: text("sector").notNull().default("food"),
  source: text("source").notNull().default("website"),
  kind: text("kind").notNull().default("request"), // request | partnership | distribution | complaint | other
  status: text("status").notNull().default("new"), // new | contacted | qualified | proposal | won | lost
  estimatedValue: numeric("estimated_value", { precision: 16, scale: 2 }).notNull().default("0"),
  currency: text("currency").notNull().default("EGP"),
  ownerId: integer("owner_id").references(() => teamMembers.id, { onDelete: "set null" }),
  message: text("message"),
  followUpDate: date("follow_up_date"),
  convertedClientId: integer("converted_client_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const catalogItems = pgTable("catalog_items", {
  id: serial("id").primaryKey(),
  sector: text("sector").notNull(),
  category: text("category").notNull().default("product"), // brand | product | vehicle | property | fuel | service
  name: text("name").notNull(),
  code: text("code"),
  brand: text("brand"),
  unit: text("unit"),
  price: numeric("price", { precision: 16, scale: 2 }).notNull().default("0"),
  cost: numeric("cost", { precision: 16, scale: 2 }).notNull().default("0"),
  currency: text("currency").notNull().default("EGP"),
  quantity: integer("quantity").notNull().default(0),
  status: text("status").notNull().default("available"), // available | low | reserved | rented | sold | maintenance | inactive
  location: text("location"),
  supplier: text("supplier"),
  specs: text("specs"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  dueDate: date("due_date"),
  priority: text("priority").notNull().default("normal"),
  status: text("status").notNull().default("todo"), // todo | in_progress | done | cancelled
  assignee: text("assignee"),
  sector: text("sector"),
  entityType: text("entity_type").notNull().default("general"), // client | contract | lead | catalog | general
  entityId: integer("entity_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
});

export const activityLogs = pgTable(
  "activity_logs",
  {
    id: serial("id").primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: integer("entity_id").notNull(),
    action: text("action").notNull(),
    description: text("description"),
    actor: text("actor").notNull().default("النظام"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("activity_entity_idx").on(t.entityType, t.entityId), index("activity_created_idx").on(t.createdAt)],
);

export const companySettings = pgTable("company_settings", {
  id: serial("id").primaryKey(),
  companyName: text("company_name").notNull().default("مجموعة سوا يونايتد"),
  companyNameEn: text("company_name_en").notNull().default("SAWA UNITED GROUP"),
  tagline: text("tagline").notNull().default("نبني الأعمال.. وأنت ترى الأثر"),
  phone: text("phone").notNull().default("+20 10 11225592"),
  whatsapp: text("whatsapp").notNull().default("201011225592"),
  email: text("email").notNull().default("info@sawaunited.net"),
  website: text("website").notNull().default("sawaunited.net"),
  instagram: text("instagram").notNull().default("sawa.united.egypt"),
  tiktok: text("tiktok").notNull().default("sawa.united"),
  domains: text("domains").notNull().default("sawa-united.net, sawafood.net, masharycar.net, sawaunited.net"),
  address: text("address").notNull().default("القاهرة، جمهورية مصر العربية"),
  markets: text("markets").notNull().default("مصر، السعودية، الإمارات، الأردن، ليبيا"),
  defaultCurrency: text("default_currency").notNull().default("EGP"),
  vatRate: numeric("vat_rate", { precision: 5, scale: 2 }).notNull().default("14"),
  renewalAlertDays: integer("renewal_alert_days").notNull().default(45),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").notNull().default("viewer"), // admin | manager | accountant | operator | viewer
    sector: text("sector"),
    phone: text("phone"),
    active: boolean("active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at"),
    // أي جلسة صدرت قبل هذا الوقت تُرفض (تغيير كلمة المرور، تعطيل الحساب، «خروج من كل الأجهزة»)
    sessionsValidAfter: timestamp("sessions_valid_after"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email)],
);

export const documents = pgTable(
  "documents",
  {
    id: serial("id").primaryKey(),
    entityType: text("entity_type").notNull(), // contract | client | lead
    entityId: integer("entity_id").notNull(),
    name: text("name").notNull(),
    mime: text("mime").notNull().default("application/octet-stream"),
    size: integer("size").notNull().default(0),
    path: text("path").notNull(),
    storage: text("storage").notNull().default("local"), // local | s3
    uploadedBy: text("uploaded_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("documents_entity_idx").on(t.entityType, t.entityId)],
);

/* =============================== الأمن والدخول =============================== */

export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull(), // "scope:identifier" — مثل email:x@y أو ip:1.2.3.4
    attempts: integer("attempts").notNull().default(0),
    lastAt: timestamp("last_at").notNull().defaultNow(),
    blockedUntil: timestamp("blocked_until"),
  },
  // فريد: يتيح زيادة العدّاد ذريًا (INSERT … ON CONFLICT) فلا يتجاوزه الطلبات المتوازية
  (t) => [uniqueIndex("login_attempts_key_idx").on(t.key)],
);

export const resetTokens = pgTable(
  "reset_tokens",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // SHA-256 للرمز — الرمز الخام لا يُخزَّن أبدًا (تسرّب القاعدة لا يكشف روابط صالحة)
    token: text("token").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    requestedIp: text("requested_ip"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("reset_tokens_token_idx").on(t.token)],
);

/* =============================== المال والفوترة =============================== */

export const exchangeRates = pgTable("exchange_rates", {
  currency: text("currency").primaryKey(),
  rateToEgp: numeric("rate_to_egp", { precision: 14, scale: 6 }).notNull().default("1"),
  source: text("source").notNull().default("يدوي"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const invoices = pgTable(
  "invoices",
  {
    id: serial("id").primaryKey(),
    number: text("number").notNull(),
    contractId: integer("contract_id").references(() => contracts.id, { onDelete: "set null" }),
    paymentId: integer("payment_id"),
    clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
    issueDate: date("issue_date").notNull(),
    dueDate: date("due_date").notNull(),
    currency: text("currency").notNull().default("EGP"),
    subtotal: numeric("subtotal", { precision: 16, scale: 2 }).notNull().default("0"),
    vatRate: numeric("vat_rate", { precision: 5, scale: 2 }).notNull().default("14"),
    vatAmount: numeric("vat_amount", { precision: 16, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 16, scale: 2 }).notNull().default("0"),
    status: text("status").notNull().default("draft"), // draft | issued | paid | void
    notes: text("notes"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("invoices_number_idx").on(t.number)],
);

/* ============================== الإشعارات والأخطاء ============================== */

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    channel: text("channel").notNull().default("whatsapp"), // whatsapp | email
    recipient: text("recipient").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    entityType: text("entity_type"),
    entityId: integer("entity_id"),
    status: text("status").notNull().default("queued"), // queued | sent | failed | manual
    deepLink: text("deep_link"),
    scheduledAt: timestamp("scheduled_at").notNull().defaultNow(),
    sentAt: timestamp("sent_at"),
    error: text("error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("notifications_status_idx").on(t.status, t.scheduledAt)],
);

export const errorLogs = pgTable("error_logs", {
  id: serial("id").primaryKey(),
  message: text("message").notNull(),
  stack: text("stack"),
  path: text("path"),
  actor: text("actor"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const backups = pgTable("backups", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  storage: text("storage").notNull().default("local"),
  path: text("path").notNull(),
  size: integer("size").notNull().default(0),
  tables: integer("tables").notNull().default(0),
  rows: integer("rows").notNull().default(0),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/* ================== منظومة الفاتورة الإلكترونية المصرية (ETA) ================== */

export const etaSubmissions = pgTable("eta_submissions", {
  id: serial("id").primaryKey(),
  invoiceId: integer("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  internalId: text("internal_id").notNull(),
  documentUuid: text("document_uuid"),
  environment: text("environment").notNull().default("preprod"),
  status: text("status").notNull().default("queued"), // queued | submitted | accepted | rejected | failed | invalid
  etaUuid: text("eta_uuid"),
  etaNumber: text("eta_number"),
  signed: boolean("signed").notNull().default(false),
  payload: text("payload"),
  responseSummary: text("response_summary"),
  error: text("error"),
  submittedBy: text("submitted_by"),
  submittedAt: timestamp("submitted_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/* ======================= مسار الاعتماد البشري على العقود ======================= */

export const contractApprovals = pgTable("contract_approvals", {
  id: serial("id").primaryKey(),
  contractId: integer("contract_id")
    .notNull()
    .references(() => contracts.id, { onDelete: "cascade" }),
  step: text("step").notNull(), // legal | finance | management | archive
  decision: text("decision").notNull().default("pending"), // pending | approved | rejected | hold
  comment: text("comment"),
  requiresDocument: boolean("requires_document").notNull().default(false),
  decidedBy: text("decided_by"),
  decidedRole: text("decided_role"),
  decidedAt: timestamp("decided_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
export type EtaSubmission = typeof etaSubmissions.$inferSelect;
export type ContractApproval = typeof contractApprovals.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type ExchangeRate = typeof exchangeRates.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type Backup = typeof backups.$inferSelect;
export type ResetToken = typeof resetTokens.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Contract = typeof contracts.$inferSelect;
export type ContractPayment = typeof contractPayments.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type CatalogItem = typeof catalogItems.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type TeamMember = typeof teamMembers.$inferSelect;
export type ActivityLog = typeof activityLogs.$inferSelect;
export type CompanySettings = typeof companySettings.$inferSelect;
