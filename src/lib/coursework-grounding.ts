export type CourseFact = {
  id: string;
  name: string;
  course_code: string;
  /** Compacted syllabus text the student uploaded. Absent on older courses. */
  syllabus_context?: string | null;
};
export type AssignmentFact = {
  course_id: string;
  name: string;
  due_at: string;
  completed: boolean;
};

/** Stored syllabus text is capped so one course can never crowd out the rest. */
export const MAX_STORED_SYLLABUS_CHARS = 60_000;
/** Prompt budget for syllabus text when one course is in focus (~6K tokens). */
export const FOCUSED_SYLLABUS_PROMPT_CHARS = 24_000;
/** Total prompt budget for syllabus text across all courses (~12K tokens). */
export const TOTAL_SYLLABUS_PROMPT_CHARS = 48_000;
/** Most open assignments the model sees: a full semester for a typical load. */
export const MAX_EVIDENCE_ASSIGNMENTS = 150;

/**
 * Shrinks extracted PDF text without losing content: unify line endings,
 * collapse runs of spaces, and drop blank-line padding. Pure, so the browser
 * can compact before saving and the server can re-check what it reads.
 */
export function compactSyllabusText(value: unknown, limit = MAX_STORED_SYLLABUS_CHARS): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\t\f\v\u00a0 ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, Math.max(0, limit));
}

export function studentTimeZone(value: unknown): string {
  if (typeof value !== "string" || value.length > 80) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return value;
  } catch {
    return "UTC";
  }
}

function syllabusBudget(courses: CourseFact[]): number {
  const withSyllabus = courses.filter((course) => course.syllabus_context?.trim()).length;
  if (!withSyllabus) return 0;
  if (courses.length === 1) return FOCUSED_SYLLABUS_PROMPT_CHARS;
  return Math.floor(
    Math.min(FOCUSED_SYLLABUS_PROMPT_CHARS / 2, TOTAL_SYLLABUS_PROMPT_CHARS / withSyllabus),
  );
}

/**
 * Saved planner facts plus each course's uploaded syllabus text. Course order
 * and wording are stable between messages so the prompt prefix stays cacheable.
 */
export function courseworkEvidence(
  courses: CourseFact[],
  assignments: AssignmentFact[],
  timezone: unknown,
  now = new Date(),
) {
  const timeZone = studentTimeZone(timezone);
  const date = new Intl.DateTimeFormat("en-US", { timeZone, dateStyle: "full" });
  const dueDate = new Intl.DateTimeFormat("en-US", {
    timeZone,
    dateStyle: "full",
  });
  const names = new Map(courses.map((course) => [course.id, course.name]));
  const items = assignments
    .filter((item) => names.has(item.course_id) && !item.completed)
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))
    .slice(0, MAX_EVIDENCE_ASSIGNMENTS);
  const budget = syllabusBudget(courses);
  const syllabusCount = courses.filter((course) => course.syllabus_context?.trim()).length;
  const evidence = JSON.stringify({
    today: date.format(now),
    timeZone,
    deadlinePrecision:
      "Calendar dates only. Deadline times are not recorded; do not infer a time of day.",
    courses: courses.slice(0, 30).map((course) => {
      const syllabus = budget ? compactSyllabusText(course.syllabus_context, budget) : "";
      return {
        name: course.name.slice(0, 150),
        code: course.course_code?.slice(0, 40),
        ...(syllabus ? { syllabus } : {}),
      };
    }),
    openAssignments: items.map((item) => ({
      course: names.get(item.course_id)?.slice(0, 150),
      title: item.name.slice(0, 200),
      due: Number.isNaN(Date.parse(item.due_at))
        ? "Unknown"
        : dueDate.format(new Date(item.due_at)),
      ...(Date.parse(item.due_at) < now.getTime() ? { status: "past due" } : {}),
    })),
  });
  const syllabusNote = syllabusCount
    ? ` Includes the syllabus you uploaded for ${syllabusCount} course${syllabusCount === 1 ? "" : "s"}.`
    : " Upload a syllabus so UniMate can use its policies, grading, and schedule.";
  return {
    evidence,
    grounding: courses.length
      ? {
          label: "Your saved coursework",
          detail: `${courses.length} course${courses.length === 1 ? "" : "s"} and ${items.length} open assignment${items.length === 1 ? "" : "s"} considered (your semester ahead and the last 30 days of past-due work).${syllabusNote} Confirm important deadlines with your instructor.`,
        }
      : {
          label: "General study help",
          detail:
            "No saved courses yet. Add your semester for help grounded in your planner. General explanations are not citations from a syllabus.",
        },
  };
}
