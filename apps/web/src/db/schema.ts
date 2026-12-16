import type { Project } from "@iotsprout/circuit";
import type { AdapterAccountType } from "next-auth/adapters";
import {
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

/** Teachers and admins arrive in Phase 12; everyone starts as a learner. */
export const roleEnum = pgEnum("user_role", ["learner", "teacher", "admin"]);
export type Role = (typeof roleEnum.enumValues)[number];

const created = () => timestamp("created_at", { mode: "date" }).notNull().defaultNow();

// users, accounts, sessions and verification_tokens follow the shape the Auth.js Drizzle
// adapter expects (property names), with snake_case columns.
export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("email_verified", { mode: "date" }),
  image: text("image"),
  role: roleEnum("role").notNull().default("learner"),
  createdAt: created(),
});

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
    createdAt: created(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => [index("projects_owner_idx").on(t.ownerId, t.updatedAt)],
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
    /** Best quiz result: right answers out of `quizTotal`, scored by the server. */
    quizRight: integer("quiz_right"),
    quizTotal: integer("quiz_total"),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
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
  (t) => [index("submissions_user_lesson_idx").on(t.userId, t.lessonId)],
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
