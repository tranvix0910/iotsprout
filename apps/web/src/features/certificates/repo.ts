import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { certificates } from "@/db/schema";

export type Certificate = typeof certificates.$inferSelect;

/** The user's certificate for a course, if issued. */
export async function findCertificate(db: Db, userId: string, courseSlug: string) {
  const [row] = await db
    .select()
    .from(certificates)
    .where(and(eq(certificates.userId, userId), eq(certificates.courseSlug, courseSlug)));
  return row;
}

/** Issues the certificate once; asking again returns the first one with its original id. */
export async function issueCertificate(
  db: Db,
  userId: string,
  courseSlug: string,
  name: string,
): Promise<Certificate> {
  await db.insert(certificates).values({ userId, courseSlug, name }).onConflictDoNothing();
  return (await findCertificate(db, userId, courseSlug))!;
}

export async function getCertificate(db: Db, id: string) {
  const [row] = await db.select().from(certificates).where(eq(certificates.id, id));
  return row;
}
