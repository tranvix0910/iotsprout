import type { Project } from "@iotsprout/circuit";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import type { Db } from "@/db";
import { projects, users } from "@/db/schema";

export interface ProjectSummary {
  id: string;
  name: string;
  isPublic: boolean;
  forkedFrom: string | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface ProjectRecord extends ProjectSummary {
  ownerId: string;
  data: Project;
}

const summary = {
  id: projects.id,
  name: projects.name,
  isPublic: projects.isPublic,
  forkedFrom: projects.forkedFrom,
  createdAt: projects.createdAt,
  updatedAt: projects.updatedAt,
};

// Every query that touches one project names the owner in its WHERE clause (or, for reads,
// allows public ones), so there is no code path that loads a project and checks it later.

export function listProjects(db: Db, ownerId: string): Promise<ProjectSummary[]> {
  return db
    .select(summary)
    .from(projects)
    .where(eq(projects.ownerId, ownerId))
    .orderBy(desc(projects.updatedAt));
}

/**
 * The project when `viewerId` owns it, or it is public and its owner is not suspended;
 * undefined otherwise.
 */
export async function getVisibleProject(
  db: Db,
  id: string,
  viewerId: string | undefined,
): Promise<ProjectRecord | undefined> {
  const shared = and(eq(projects.isPublic, true), isNull(users.suspendedAt));
  const [row] = await db
    .select({ p: projects })
    .from(projects)
    .innerJoin(users, eq(users.id, projects.ownerId))
    .where(
      and(eq(projects.id, id), viewerId ? or(eq(projects.ownerId, viewerId), shared) : shared),
    );
  return row?.p;
}

export async function createProject(
  db: Db,
  ownerId: string,
  values: { name: string; data: Project; forkedFrom?: string },
): Promise<ProjectRecord> {
  const [row] = await db
    .insert(projects)
    .values({ ownerId, ...values })
    .returning();
  return row!;
}

/** Updates the owner's project; undefined when it does not exist or belongs to someone else. */
export async function updateProject(
  db: Db,
  ownerId: string,
  id: string,
  values: { name?: string; data?: Project; isPublic?: boolean },
): Promise<ProjectRecord | undefined> {
  const [row] = await db
    .update(projects)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId)))
    .returning();
  return row;
}

export async function deleteProject(db: Db, ownerId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(projects)
    .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId)))
    .returning({ id: projects.id });
  return rows.length > 0;
}
