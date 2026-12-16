/** Where a learner is with one assignment. */
export type AssignmentState = "not-started" | "in-progress" | "overdue" | "submitted" | "late";

export const STATE_LABEL: Record<AssignmentState, string> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  overdue: "Overdue",
  submitted: "Submitted",
  late: "Submitted late",
};

/**
 * `submittedAt` is the lesson's completion or the project submission; `started` is any
 * progress or a started project. Late means submitted after the due date.
 */
export function assignmentState(
  a: { dueAt: Date | null },
  w: { started: boolean; submittedAt: Date | null },
  now = new Date(),
): AssignmentState {
  if (w.submittedAt) return a.dueAt && w.submittedAt > a.dueAt ? "late" : "submitted";
  if (a.dueAt && now > a.dueAt) return "overdue";
  return w.started ? "in-progress" : "not-started";
}
