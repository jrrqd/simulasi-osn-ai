import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** Column type for Postgres `timestamptz` (see SCHEMA_DDL in src/db/index.ts). */
function tzTimestamp(name: string) {
  return timestamp(name, { withTimezone: true });
}

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("student"),
  banned: boolean("banned").notNull().default(false),
  banReason: text("ban_reason"),
  banExpires: tzTimestamp("ban_expires"),
  birthDate: text("birth_date"),
  schoolName: text("school_name"),
  grade: text("grade"),
  city: text("city"),
  onboardingCompletedAt: tzTimestamp("onboarding_completed_at"),
  profilePromptSnoozedUntil: tzTimestamp("profile_prompt_snoozed_until"),
  /** Floating AI assistant mascot: none | cat (Jacky) | dog (Ichi) */
  assistantPet: text("assistant_pet").notNull().default("cat"),
  /** Competition cycle: pre-seleksi | semifinal | final */
  phase: text("phase").notNull().default("pre-seleksi"),
  /** Student tier: free | vip | test (ignored for admins) */
  userType: text("user_type").notNull().default("free"),
  /** When paid VIP membership ends (null = not a timed VIP / test / admin). */
  vipExpiresAt: tzTimestamp("vip_expires_at"),
  createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: tzTimestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  impersonatedBy: text("impersonated_by"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: tzTimestamp("access_token_expires_at"),
  refreshTokenExpiresAt: tzTimestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: tzTimestamp("expires_at").notNull(),
  createdAt: tzTimestamp("created_at").defaultNow(),
  updatedAt: tzTimestamp("updated_at").defaultNow(),
});

export const attempts = pgTable(
  "attempts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    problemId: text("problem_id").notNull(),
    source: text("source").notNull().default("curated"),
    track: text("track").notNull(),
    topic: text("topic").notNull(),
    difficulty: integer("difficulty").notNull().default(2),
    answerType: text("answer_type").notNull(),
    submittedAnswer: jsonb("submitted_answer").notNull(),
    isCorrect: boolean("is_correct").notNull(),
    score: doublePrecision("score").notNull(),
    maxScore: doublePrecision("max_score").notNull().default(1),
    durationMs: integer("duration_ms").notNull().default(0),
    mockSessionId: text("mock_session_id"),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("attempts_user_idx").on(t.userId),
    index("attempts_user_topic_idx").on(t.userId, t.topic),
    index("attempts_user_created_idx").on(t.userId, t.createdAt),
    index("attempts_user_problem_idx").on(t.userId, t.problemId),
  ],
);

export const mockSessions = pgTable(
  "mock_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mockId: text("mock_id").notNull(),
    status: text("status").notNull().default("in_progress"),
    answers: jsonb("answers").notNull().default({}),
    score: doublePrecision("score"),
    maxScore: doublePrecision("max_score"),
    /** Weighted section summary (OSN AI 2026 scoring). */
    scoreSummary: jsonb("score_summary"),
    /** ICPC-style penalty minutes (tie-breaker). */
    totalAttempts: integer("total_attempts").notNull().default(0),
    penaltyMinutes: integer("penalty_minutes").notNull().default(0),
    lastSubmitAt: tzTimestamp("last_submit_at"),
    /** Per-problem attempt/lock state for live tracker. */
    penaltyState: jsonb("penalty_state").notNull().default({}),
    startedAt: tzTimestamp("started_at").notNull().defaultNow(),
    endsAt: tzTimestamp("ends_at").notNull(),
    submittedAt: tzTimestamp("submitted_at"),
    /** Integrity audit trail for hybrid proctoring during timed mocks. */
    integrityEvents: jsonb("integrity_events").notNull().default([]),
    integrityViolationCount: integer("integrity_violation_count")
      .notNull()
      .default(0),
    integrityFlagged: boolean("integrity_flagged").notNull().default(false),
    integrityForcedSubmit: boolean("integrity_forced_submit")
      .notNull()
      .default(false),
  },
  (t) => [
    index("mock_sessions_user_idx").on(t.userId),
    index("mock_sessions_user_status_started_idx").on(
      t.userId,
      t.status,
      t.startedAt,
    ),
  ],
);

/** Per-problem submit log for ICPC-style penalty / tie-breaker. */
export const submissionEvents = pgTable(
  "submission_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mockSessionId: text("mock_session_id")
      .notNull()
      .references(() => mockSessions.id, { onDelete: "cascade" }),
    problemId: text("problem_id").notNull(),
    kind: text("kind").notNull(), // submit | lock
    correct: boolean("correct"),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("submission_events_session_idx").on(t.mockSessionId),
    index("submission_events_user_idx").on(t.userId),
  ],
);

export const topicMastery = pgTable(
  "topic_mastery",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    track: text("track").notNull(),
    topic: text("topic").notNull(),
    mastery: doublePrecision("mastery").notNull().default(0),
    attemptsCount: integer("attempts_count").notNull().default(0),
    correctCount: integer("correct_count").notNull().default(0),
    avgDurationMs: integer("avg_duration_ms").notNull().default(0),
    updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("topic_mastery_user_topic_uidx").on(t.userId, t.topic),
  ],
);

export const lessonProgress = pgTable(
  "lesson_progress",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    status: text("status").notNull().default("in_progress"),
    checksPassed: jsonb("checks_passed")
      .$type<Record<string, boolean>>()
      .notNull()
      .default({}),
    completedAt: tzTimestamp("completed_at"),
    updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("lesson_progress_user_lesson_uidx").on(t.userId, t.lessonId),
    index("lesson_progress_user_idx").on(t.userId),
  ],
);

/** Spaced-repetition state per lesson check-question (SM-2 lite). */
export const checkAttempts = pgTable(
  "check_attempts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    questionId: text("question_id").notNull(),
    lastSeenAt: tzTimestamp("last_seen_at").notNull().defaultNow(),
    correctCount: integer("correct_count").notNull().default(0),
    wrongStreak: integer("wrong_streak").notNull().default(0),
    ease: doublePrecision("ease").notNull().default(2.5),
    intervalDays: doublePrecision("interval_days").notNull().default(0),
    dueAt: tzTimestamp("due_at").notNull().defaultNow(),
    updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("check_attempts_user_lesson_q_uidx").on(
      t.userId,
      t.lessonId,
      t.questionId,
    ),
    index("check_attempts_user_due_idx").on(t.userId, t.dueAt),
  ],
);

/** AI/admin-generated extra check questions for a lesson (soft-deletable). */
export const generatedLessonChecks = pgTable(
  "generated_lesson_checks",
  {
    id: text("id").primaryKey(),
    lessonId: text("lesson_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    hidden: boolean("hidden").notNull().default(false),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
    updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("generated_lesson_checks_lesson_idx").on(t.lessonId),
  ],
);

export const aiProviderSettings = pgTable("ai_provider_settings", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" })
    .unique(),
  baseUrl: text("base_url").notNull(),
  modelId: text("model_id").notNull(),
  apiKeyCiphertext: text("api_key_ciphertext").notNull(),
  apiKeyIv: text("api_key_iv").notNull(),
  apiKeyTag: text("api_key_tag").notNull(),
  lastTestedAt: tzTimestamp("last_tested_at"),
  lastTestOk: boolean("last_test_ok"),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
});

export const systemAiProviderSettings = pgTable("system_ai_provider_settings", {
  id: text("id").primaryKey().default("default"),
  baseUrl: text("base_url").notNull(),
  modelId: text("model_id").notNull(),
  apiKeyCiphertext: text("api_key_ciphertext").notNull(),
  apiKeyIv: text("api_key_iv").notNull(),
  apiKeyTag: text("api_key_tag").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  lastTestedAt: tzTimestamp("last_tested_at"),
  lastTestOk: boolean("last_test_ok"),
  updatedBy: text("updated_by").references(() => user.id, {
    onDelete: "set null",
  }),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
});

export const generatedProblems = pgTable(
  "generated_problems",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    payload: jsonb("payload").notNull(),
    track: text("track").notNull(),
    topic: text("topic").notNull(),
    difficulty: integer("difficulty").notNull(),
    difficultyMode: text("difficulty_mode").notNull().default("medium"),
    title: text("title").notNull().default(""),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("generated_problems_user_idx").on(t.userId),
    index("generated_problems_pool_idx").on(t.track, t.topic, t.createdAt),
  ],
);

/** Runtime admin edits/hides for curated (and optional AI) practice problems. */
export const problemOverrides = pgTable("problem_overrides", {
  id: text("id").primaryKey(),
  payload: jsonb("payload").$type<Record<string, unknown> | null>(),
  hidden: boolean("hidden").notNull().default(false),
  updatedBy: text("updated_by").references(() => user.id, {
    onDelete: "set null",
  }),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
});

export const generatedMocks = pgTable(
  "generated_mocks",
  {
    id: text("id").primaryKey(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    durationMinutes: integer("duration_minutes").notNull().default(30),
    difficultyMode: text("difficulty_mode").notNull().default("medium"),
    problemIds: jsonb("problem_ids").notNull().$type<string[]>(),
    track: text("track").notNull(),
    kind: text("kind").notNull().default("ai"),
    /** standard | kaggle — drives exam UI + integrity policy. */
    examFormat: text("exam_format").notNull().default("standard"),
    penaltyEnabled: boolean("penalty_enabled").notNull().default(true),
    penaltyMinutesPerWrong: integer("penalty_minutes_per_wrong")
      .notNull()
      .default(1),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("generated_mocks_created_by_idx").on(t.createdBy),
    index("generated_mocks_created_at_idx").on(t.createdAt),
  ],
);

/** Runtime admin edits/hides for curated (and optional AI) mock exams. */
export const mockOverrides = pgTable("mock_overrides", {
  id: text("id").primaryKey(),
  payload: jsonb("payload").$type<Record<string, unknown> | null>(),
  hidden: boolean("hidden").notNull().default(false),
  updatedBy: text("updated_by").references(() => user.id, {
    onDelete: "set null",
  }),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
});

/** Landing-page countdown milestones (admin-managed). */
export const countdownPhases = pgTable(
  "countdown_phases",
  {
    id: text("id").primaryKey(),
    label: text("label").notNull(),
    dateLabel: text("date_label").notNull(),
    /** ISO-8601 instant, typically WIB (+07:00). */
    at: text("at").notNull(),
    endsAt: text("ends_at"),
    sortOrder: integer("sort_order").notNull().default(0),
    enabled: boolean("enabled").notNull().default(true),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("countdown_phases_sort_idx").on(t.sortOrder, t.at)],
);

/** IOAI Education Hub knowledge-base entries (seeded from JSON, admin-editable). */
export const ioaiResources = pgTable(
  "ioai_resources",
  {
    id: text("id").primaryKey(),
    category: text("category").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    summary: text("summary").notNull(),
    region: text("region"),
    year: integer("year"),
    domains: jsonb("domains").notNull().$type<string[]>().default([]),
    topics: jsonb("topics").notNull().$type<string[]>().default([]),
    promptHint: text("prompt_hint"),
    /** curated = seeded from JSON; admin = created in console */
    source: text("source").notNull().default("curated"),
    hidden: boolean("hidden").notNull().default(false),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("ioai_resources_category_idx").on(t.category),
    index("ioai_resources_hidden_idx").on(t.hidden),
  ],
);

export const reviewThreads = pgTable("review_threads", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  problemId: text("problem_id").notNull(),
  attemptId: text("attempt_id"),
  createdAt: tzTimestamp("created_at").notNull().defaultNow(),
});

export const reviewMessages = pgTable("review_messages", {
  id: text("id").primaryKey(),
  threadId: text("thread_id")
    .notNull()
    .references(() => reviewThreads.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: tzTimestamp("created_at").notNull().defaultNow(),
});

/** Public news hub snippets (RSS titles + short summaries; full article stays at source URL). */
export const newsItems = pgTable(
  "news_items",
  {
    id: text("id").primaryKey(),
    canonicalUrl: text("canonical_url").notNull().unique(),
    title: text("title").notNull(),
    sourceName: text("source_name").notNull(),
    sourceHost: text("source_host").notNull(),
    summary: text("summary").notNull(),
    keyword: text("keyword").notNull(),
    publishedAt: tzTimestamp("published_at"),
    fetchedAt: tzTimestamp("fetched_at").notNull().defaultNow(),
  },
  (t) => [
    index("news_items_published_idx").on(t.publishedAt),
    index("news_items_host_title_idx").on(t.sourceHost, t.title),
  ],
);

/** Singleton admin config for /berita RSS keywords + refresh cadence. */
export const newsFeedSettings = pgTable("news_feed_settings", {
  id: text("id").primaryKey().default("default"),
  keywords: jsonb("keywords").$type<string[]>().notNull(),
  /** Hours between refreshes: 1 | 6 | 12 | 24 | 168 (weekly). */
  intervalHours: integer("interval_hours").notNull().default(24),
  /** WIB hour (0–23) that anchors the schedule (e.g. 6 → 06:00 WIB). */
  anchorHourWib: integer("anchor_hour_wib").notNull().default(6),
  /** WIB weekday for weekly schedule: 0=Minggu … 6=Sabtu (JS getDay). Default Senin. */
  anchorWeekdayWib: integer("anchor_weekday_wib").notNull().default(1),
  enabled: boolean("enabled").notNull().default(true),
  lastRefreshAt: tzTimestamp("last_refresh_at"),
  lastRefreshOk: boolean("last_refresh_ok"),
  lastRefreshMessage: text("last_refresh_message"),
  updatedBy: text("updated_by").references(() => user.id, {
    onDelete: "set null",
  }),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
});

/** Per-tier facility flags (free | vip | test | admin). JSON: Record<featureId, boolean>. */
export const accessPolicies = pgTable("access_policies", {
  tier: text("tier").primaryKey(),
  features: jsonb("features")
    .$type<Record<string, boolean>>()
    .notNull(),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
});

/** One row per user message that consumed an AI-assistant quota slot. */
export const assistantChatEvents = pgTable(
  "assistant_chat_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("assistant_chat_events_user_created_idx").on(t.userId, t.createdAt),
  ],
);

/** piti checkout order (reference = id, max 64 chars). */
export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    productCode: text("product_code").notNull(),
    productSnapshot: jsonb("product_snapshot")
      .$type<{
        code: string;
        name: string;
        amountIdr: number;
        vipDays: number;
      }>()
      .notNull(),
    amountIdr: integer("amount_idr").notNull(),
    status: text("status").notNull(),
    payerName: text("payer_name"),
    payerEmail: text("payer_email"),
    payerPhone: text("payer_phone"),
    guardianAckAt: tzTimestamp("guardian_ack_at"),
    project: text("project").notNull().default("osn-ai"),
    paidAt: tzTimestamp("paid_at"),
    paidLate: boolean("paid_late").notNull().default(false),
    fulfilledAt: tzTimestamp("fulfilled_at"),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
    updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("orders_user_created_idx").on(t.userId, t.createdAt),
    index("orders_status_created_idx").on(t.status, t.createdAt),
  ],
);

export const pitiPayments = pgTable(
  "piti_payments",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    attempt: integer("attempt").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    mode: text("mode").notNull(),
    method: text("method"),
    status: text("status").notNull(),
    amount: integer("amount").notNull(),
    fee: integer("fee"),
    net: integer("net"),
    checkoutUrl: text("checkout_url").notNull(),
    expiresAt: tzTimestamp("expires_at"),
    paidAt: tzTimestamp("paid_at"),
    paidLate: boolean("paid_late").notNull().default(false),
    reviewReason: text("review_reason"),
    raw: jsonb("raw").$type<Record<string, unknown>>(),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
    updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("piti_payments_order_attempt_idx").on(t.orderId, t.attempt)],
);

export const entitlementGrants = pgTable(
  "entitlement_grants",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(),
    amount: integer("amount").notNull(),
    startsAt: tzTimestamp("starts_at").notNull(),
    endsAt: tzTimestamp("ends_at").notNull(),
    source: text("source").notNull(),
    reversedAt: tzTimestamp("reversed_at"),
    reversalReason: text("reversal_reason"),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("entitlement_grants_order_kind_idx").on(t.orderId, t.kind)],
);

export const webhookEvents = pgTable("webhook_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  mode: text("mode").notNull(),
  paymentId: text("payment_id"),
  signatureOk: boolean("signature_ok").notNull().default(true),
  receivedAt: tzTimestamp("received_at").notNull().defaultNow(),
  processedAt: tzTimestamp("processed_at"),
  status: text("status").notNull(),
  error: text("error"),
  raw: jsonb("raw").$type<Record<string, unknown>>().notNull(),
});

export const refunds = pgTable("refunds", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "restrict" }),
  amount: integer("amount").notNull(),
  status: text("status").notNull(),
  reason: text("reason"),
  requestedBy: text("requested_by"),
  createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  updatedAt: tzTimestamp("updated_at").notNull().defaultNow(),
});

/** Idempotent Trakteer payment ledger for VIP grants. */
export const trakteerPayments = pgTable("trakteer_payments", {
  orderId: text("order_id").primaryKey(),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  amountIdr: integer("amount_idr").notNull(),
  supporterMessage: text("supporter_message"),
  raw: jsonb("raw").$type<Record<string, unknown>>().notNull(),
  createdAt: tzTimestamp("created_at").notNull().defaultNow(),
});

/** Light ADR-style notes from Study/Practice assistants (hybrid /teach). */
export const assistantLearningRecords = pgTable(
  "assistant_learning_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    topic: text("topic"),
    lessonId: text("lesson_id"),
    problemId: text("problem_id"),
    status: text("status").notNull(),
    note: text("note").notNull(),
    createdAt: tzTimestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("assistant_learning_records_user_created_idx").on(
      t.userId,
      t.createdAt,
    ),
  ],
);
