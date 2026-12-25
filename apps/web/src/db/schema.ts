import type { Project } from "@iotsprout/circuit";
import { sql } from "drizzle-orm";
import type { AdapterAccountType } from "next-auth/adapters";
import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** Everyone starts as a learner; admins (and ADMIN_EMAILS) make teachers and admins. */
export const roleEnum = pgEnum("user_role", ["learner", "teacher", "admin"]);
export type Role = (typeof roleEnum.enumValues)[number];

const created = () => timestamp("created_at", { mode: "date" }).notNull().defaultNow();

// users, accounts, sessions and verification_tokens follow the shape the Auth.js Drizzle
// adapter expects (property names), with snake_case columns.
export const users = pgTable(
  "users",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text("name"),
    email: text("email").unique(),
    emailVerified: timestamp("email_verified", { mode: "date" }),
    image: text("image"),
    role: roleEnum("role").notNull().default("learner"),
    createdAt: created(),
    /** Public profile address, /u/<handle>. Lowercase, unique, set in settings. */
    handle: text("handle").unique(),
    /** Set while an admin has suspended the account: no sign-in, no public content. */
    suspendedAt: timestamp("suspended_at", { mode: "date" }),
    /** Board tokens for the MQTT broker carry this; raising it revokes the ones already issued. */
    mqttTokenVersion: integer("mqtt_token_version").notNull().default(0),
    /** The public profile is off until the learner turns it on; then each section can be hidden. */
    /** "picture" shows `image` (from GitHub or Google); "initials" draws the first letters. */
    avatar: text("avatar", { enum: ["initials", "picture"] })
      .notNull()
      .default("initials"),
    profilePublic: boolean("profile_public").notNull().default(false),
    profileShowCourses: boolean("profile_show_courses").notNull().default(true),
    profileShowProjects: boolean("profile_show_projects").notNull().default(true),
    /** Email preferences. Nothing is sent without opting in. */
    emailClassUpdates: boolean("email_class_updates").notNull().default(false),
    emailNews: boolean("email_news").notNull().default(false),
  },
  (t) => [index("users_created_idx").on(t.createdAt)],
);

export const accounts = pgTable(
  "accounts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

/** A saved circuit and sketch. `data` is validated with the circuit Project schema on write. */
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    data: jsonb("data").$type<Project>().notNull(),
    isPublic: boolean("is_public").notNull().default(false),
    forkedFrom: uuid("forked_from"),
    /** Set on the copy a learner starts for a project assignment. */
    assignmentId: uuid("assignment_id").references((): AnyPgColumn => assignments.id, {
      onDelete: "set null",
    }),
    createdAt: created(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("projects_owner_idx").on(t.ownerId, t.updatedAt),
    index("projects_public_idx")
      .on(t.updatedAt)
      .where(sql`${t.isPublic}`),
  ],
);

/** Lesson progress per user. `lessonId` is "<course>/<lesson>". */
export const progress = pgTable(
  "progress",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    status: text("status", { enum: ["started", "completed"] }).notNull(),
    /** Numbers of the finished steps, sorted. */
    steps: jsonb("steps").$type<number[]>().notNull().default([]),
    /** The step the learner was last on. */
    currentStep: integer("current_step").notNull().default(1),
    /** When every step was first finished; decides whether an assignment was late. */
    completedAt: timestamp("completed_at", { mode: "date" }),
    /** Best quiz result: right answers out of `quizTotal`, scored by the server. */
    quizRight: integer("quiz_right"),
    quizTotal: integer("quiz_total"),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.lessonId] }),
    // Admin statistics: completions and drop-off per lesson, active learners per week.
    index("progress_lesson_idx").on(t.lessonId, t.status, t.currentStep),
    index("progress_updated_idx").on(t.updatedAt, t.userId),
  ],
);

/** A checkpoint attempt: the project as submitted and the grader's result (Phase 8). */
export const submissions = pgTable(
  "submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    checkpointId: text("checkpoint_id").notNull(),
    data: jsonb("data").$type<Project>().notNull(),
    passed: boolean("passed").notNull(),
    result: jsonb("result"),
    createdAt: created(),
  },
  (t) => [
    index("submissions_user_lesson_idx").on(t.userId, t.lessonId),
    index("submissions_checkpoint_idx").on(t.lessonId, t.checkpointId, t.passed),
  ],
);

export const reportReasonEnum = pgEnum("report_reason", [
  "spam",
  "offensive",
  "personal-info",
  "copyright",
  "other",
]);
export type ReportReason = (typeof reportReasonEnum.enumValues)[number];

/** A learner's report about a public project or profile, waiting in the admin queue. */
export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Exactly one of projectId (a project report) and profileUserId (a profile report). */
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    profileUserId: text("profile_user_id").references(() => users.id, { onDelete: "cascade" }),
    reason: reportReasonEnum("reason").notNull(),
    note: text("note").notNull().default(""),
    status: text("status", { enum: ["open", "dismissed", "actioned"] })
      .notNull()
      .default("open"),
    resolvedAt: timestamp("resolved_at", { mode: "date" }),
    createdAt: created(),
  },
  (t) => [index("reports_status_idx").on(t.status, t.createdAt)],
);

/**
 * Every admin action: who, what, when and why. Rows are never updated except when a user
 * deletes their account, which sets their ids to null (the foreign keys do it). `details`
 * holds ids and settings only, never names or email addresses, so nothing personal remains.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    /** The user the action was about, if any. */
    targetUserId: text("target_user_id").references(() => users.id, { onDelete: "set null" }),
    /** Another target: "project:<uuid>", "report:<uuid>". */
    target: text("target"),
    reason: text("reason").notNull().default(""),
    details: jsonb("details").$type<Record<string, string | number | boolean | null>>(),
    createdAt: created(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt)],
);

/** A teacher's class. Learners join with the code until it expires or the class is archived. */
export const classes = pgTable(
  "classes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    joinCode: text("join_code").notNull().unique(),
    codeExpiresAt: timestamp("code_expires_at", { mode: "date" }).notNull(),
    archivedAt: timestamp("archived_at", { mode: "date" }),
    createdAt: created(),
  },
  (t) => [index("classes_teacher_idx").on(t.teacherId, t.createdAt)],
);

export const classMembers = pgTable(
  "class_members",
  {
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.classId, t.userId] }),
    index("class_members_user_idx").on(t.userId),
  ],
);

/** A lesson, or a starting project (copied in), set for a class with an optional due date. */
export const assignments = pgTable(
  "assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    kind: text("kind", { enum: ["lesson", "project"] }).notNull(),
    /** For lessons: "<course>/<lesson>"; the lesson's completion is the submission. */
    lessonId: text("lesson_id"),
    /** For projects: the starting project, copied when the assignment is made. */
    starter: jsonb("starter").$type<Project>(),
    dueAt: timestamp("due_at", { mode: "date" }),
    createdAt: created(),
  },
  (t) => [index("assignments_class_idx").on(t.classId, t.createdAt)],
);

/** A learner's submitted project for a project assignment (a snapshot, read-only). */
export const assignmentSubmissions = pgTable(
  "assignment_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The learner's own project the assignment was started as, while it exists. */
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    data: jsonb("data").$type<Project>().notNull(),
    submittedAt: timestamp("submitted_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("assignment_submissions_one").on(t.assignmentId, t.userId)],
);

/**
 * A course completion certificate. Anyone with the id can view it at /certificates/<id>;
 * the id is random, so certificates cannot be listed. One per user and course.
 */
export const certificates = pgTable(
  "certificates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseSlug: text("course_slug").notNull(),
    /** The name to show, chosen by the learner when the certificate was issued. */
    name: text("name").notNull(),
    issuedAt: created(),
  },
  (t) => [uniqueIndex("certificates_user_course_idx").on(t.userId, t.courseSlug)],
);

/** A user's device dashboard: widgets bound to topics in their MQTT space (T11.3). */
export const dashboards = pgTable("dashboards", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Validated with DashboardBody (features/iot/dashboard.ts) on write. */
  widgets: jsonb("widgets").$type<unknown[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
});

/**
 * A learner's best accepted run in a competition (T15.25): the server re-ran their sketch in
 * the official arena and every rule passed. One row per user and competition, replaced only by
 * a faster run. `codeHash` (sha256 of the code) lets the same sketch be re-checked.
 */
export const competitionRuns = pgTable(
  "competition_runs",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    competition: text("competition").notNull(),
    /** Simulated time, ms; lower is better. */
    timeMs: integer("time_ms").notNull(),
    code: text("code").notNull(),
    codeHash: text("code_hash").notNull(),
    submittedAt: timestamp("submitted_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.competition] }),
    index("competition_runs_rank_idx").on(t.competition, t.timeMs, t.submittedAt),
  ],
);
