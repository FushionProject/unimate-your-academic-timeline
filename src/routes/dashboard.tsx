import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Circle,
  Filter,
  Loader2,
  MessageCircleQuestion,
  NotebookPen,
  Plus,
  Puzzle,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  addDays,
  differenceInCalendarDays,
  format,
  isBefore,
  startOfDay,
  startOfWeek,
} from "date-fns";
import { ProtectedRoute } from "../components/protected-route";
import {
  useAddAssignment,
  useAddCourse,
  useAssignments,
  useCourses,
  useRemoveAssignment,
  useRemoveCourse,
  useToggleAssignment,
} from "../lib/courses";
import {
  buildDailyBrief,
  buildPressureItems,
  buildSemesterWeeks,
  describePressureWeek,
  isBreakItem,
  type AcademicItemType,
  type PressureItem,
  type PressureLevel,
} from "../lib/semester-pressure";
import { useSemesterEndDate } from "../hooks/use-semester-end-date";
import { formatSemesterEndDate } from "../lib/semester-date";
import { useIsPro } from "../lib/profile";
import { getCompanionStoreUrl } from "../lib/companion-store";
import { ExperienceSwitch } from "../components/journey-experience";
import { askJourneyHref, useJourneyExperience } from "../lib/journey-experience";
import { SemesterStart } from "../components/semester-start";
import { LogoMark } from "../components/logo-mark";
import { SavedAssignments } from "../components/saved-assignments";
import "../journey.css";

export const Route = createFileRoute("/dashboard")({
  component: () => (
    <ProtectedRoute>
      <Dashboard />
    </ProtectedRoute>
  ),
});

const pressureStyles: Record<PressureLevel, string> = {
  empty: "bg-secondary/45 text-muted-foreground border-border/50",
  light: "bg-[#F5C518]/18 text-foreground border-[#F5C518]/25",
  moderate: "bg-[#F5C518]/38 text-foreground border-[#F5C518]/45",
  busy: "bg-amber-500/70 text-amber-950 border-amber-500/70",
  overloaded: "bg-orange-600 text-white border-orange-600",
};

const pressureLabels: Record<PressureLevel, string> = {
  empty: "Open",
  light: "Light",
  moderate: "Moderate",
  busy: "Busy",
  overloaded: "Packed",
};

const itemTypeLabels: Record<AcademicItemType, string> = {
  assignment: "Assignment",
  quiz: "Quiz",
  paper: "Paper",
  project: "Project",
  exam: "Exam",
  break: "No class",
};

function Dashboard() {
  const { classic } = useJourneyExperience();
  const coursesQuery = useCourses();
  const assignmentsQuery = useAssignments();
  const { data: courses = [], isLoading: coursesLoading, isError: coursesError } = coursesQuery;
  const {
    data: assignments = [],
    isLoading: assignmentsLoading,
    isError: assignmentsError,
  } = assignmentsQuery;
  const addCourse = useAddCourse();
  const removeCourse = useRemoveCourse();
  const addAssignment = useAddAssignment();
  const removeAssignment = useRemoveAssignment();
  const toggleAssignment = useToggleAssignment();
  const {
    semesterEndDate,
    isSaving: semesterDateSaving,
    saveSemesterEndDate,
  } = useSemesterEndDate();

  const [courseFilter, setCourseFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<AcademicItemType | "all">("all");
  const [selectedWeekId, setSelectedWeekId] = useState<string | null>(null);
  const [courseName, setCourseName] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [assignmentName, setAssignmentName] = useState("");
  const [assignmentCourseId, setAssignmentCourseId] = useState("");
  const [assignmentDue, setAssignmentDue] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [completionMessage, setCompletionMessage] = useState("");
  const [companionInstalled, setCompanionInstalled] = useState(false);
  const [semesterEndInput, setSemesterEndInput] = useState(semesterEndDate ?? "");
  const [semesterDateMessage, setSemesterDateMessage] = useState("");
  const storeUrl = getCompanionStoreUrl(import.meta.env.VITE_COMPANION_STORE_URL);
  const { data: isPro, isLoading: proLoading, isError: proError } = useIsPro();

  useEffect(() => setSemesterEndInput(semesterEndDate ?? ""), [semesterEndDate]);

  useEffect(() => {
    const detectCompanion = () => {
      setCompanionInstalled(Boolean(document.getElementById("unimate-companion-host")));
    };
    detectCompanion();
    const observer = new MutationObserver(detectCompanion);
    observer.observe(document.documentElement, { childList: true });
    return () => observer.disconnect();
  }, []);

  const pressureItems = useMemo(
    () => buildPressureItems(assignments, courses),
    [assignments, courses],
  );
  const filteredItems = useMemo(
    () =>
      pressureItems.filter(
        (item) =>
          (courseFilter === "all" || item.course_id === courseFilter) &&
          (typeFilter === "all" || item.itemType === typeFilter),
      ),
    [courseFilter, pressureItems, typeFilter],
  );
  const weeks = useMemo(() => buildSemesterWeeks(filteredItems), [filteredItems]);
  const outsideMapCount =
    filteredItems.length - weeks.reduce((count, week) => count + week.items.length, 0);
  const dailyBrief = useMemo(() => buildDailyBrief(pressureItems), [pressureItems]);
  const busiestWeek = useMemo(
    () =>
      weeks.reduce(
        (busiest, week) => (week.pressure > busiest.pressure ? week : busiest),
        weeks[0],
      ),
    [weeks],
  );
  const currentWeekId = format(startOfWeek(new Date(), { weekStartsOn: 1 }), "yyyy-MM-dd");
  // Default to this week, so "Plan this week" never points at a past week.
  const selectedWeek =
    weeks.find((week) => week.id === selectedWeekId) ||
    weeks.find((week) => week.id === currentWeekId) ||
    busiestWeek;
  const today = startOfDay(new Date());
  const weekAhead = addDays(today, 7);
  const thisWeekItems = pressureItems.filter((item) => {
    const due = new Date(item.due_at);
    return (
      !item.completed && !isBreakItem(item) && !isBefore(due, today) && isBefore(due, weekAhead)
    );
  });
  const loading = coursesLoading || assignmentsLoading;
  const loadError = coursesError || assignmentsError;
  useEffect(() => {
    if (loading || loadError) return;
    // A review fallback can arrive before course queries finish. Focus the
    // requested form once it exists, rather than leaving the student at the top.
    const hash = window.location.hash;
    if (hash !== "#course-setup" && hash !== "#deadline-setup") return;
    const target = document.getElementById(hash.slice(1));
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }, [loading, loadError]);
  const progressPercent = dailyBrief.totalCount
    ? Math.round((dailyBrief.completedCount / dailyBrief.totalCount) * 100)
    : 0;

  const handleToggleAssignment = (item: PressureItem) => {
    setCompletionMessage("");
    toggleAssignment.mutate(
      { id: item.id, completed: item.completed },
      {
        onSuccess: () => {
          setCompletionMessage(
            item.completed
              ? `${item.name} is back on your list.`
              : `${item.name} is done. Your next step is already waiting below.`,
          );
        },
        onError: () => {
          setCompletionMessage(`We couldn't update ${item.name}. Try again in a moment.`);
        },
      },
    );
  };

  const handleRemoveAssignment = (item: PressureItem) => {
    if (!window.confirm(`Delete “${item.name}”? This cannot be undone.`)) return;
    setCompletionMessage("");
    removeAssignment.mutate(item.id, {
      onError: () => {
        setCompletionMessage(`We couldn't delete ${item.name}. Try again in a moment.`);
      },
    });
  };

  const handleRemoveCourse = (courseId: string, courseName: string) => {
    const deadlineCount = assignments.filter(
      (assignment) => assignment.course_id === courseId,
    ).length;
    if (
      !window.confirm(
        `Delete “${courseName}” and its ${deadlineCount} saved deadline${deadlineCount === 1 ? "" : "s"}? This cannot be undone.`,
      )
    )
      return;
    setFormMessage("");
    removeCourse.mutate(courseId, {
      onError: () => {
        setFormMessage(`We couldn't delete ${courseName}. Try again in a moment.`);
      },
    });
  };

  const addNewCourse = () => {
    if (!courseName.trim()) return;
    setFormMessage("");
    if (
      courses.some(
        (course) =>
          course.name.trim().toLowerCase() === courseName.trim().toLowerCase() ||
          (courseCode.trim() &&
            course.course_code.trim().toLowerCase() === courseCode.trim().toLowerCase()),
      )
    ) {
      setFormMessage("That course is already saved.");
      return;
    }
    addCourse.mutate(
      { name: courseName.trim(), course_code: courseCode.trim() },
      {
        onSuccess: () => {
          setCourseName("");
          setCourseCode("");
          setFormMessage("Course added.");
        },
        onError: () => {
          setFormMessage("We couldn't add that course. Check your connection and try again.");
        },
      },
    );
  };

  const addNewAssignment = () => {
    if (!assignmentName.trim() || !assignmentCourseId || !assignmentDue) return;
    const dueAt = new Date(`${assignmentDue}T12:00:00`).toISOString();
    const duplicate = assignments.some(
      (assignment) =>
        assignment.course_id === assignmentCourseId &&
        assignment.name.trim().toLowerCase() === assignmentName.trim().toLowerCase() &&
        new Date(assignment.due_at).toDateString() === new Date(dueAt).toDateString(),
    );
    if (duplicate) {
      setFormMessage("That deadline is already saved.");
      return;
    }
    addAssignment.mutate(
      { name: assignmentName.trim(), course_id: assignmentCourseId, due_at: dueAt },
      {
        onSuccess: () => {
          setAssignmentName("");
          setAssignmentDue("");
          setFormMessage("Deadline added to your semester map.");
        },
        onError: () => {
          setFormMessage("We couldn't add that deadline. Check your connection and try again.");
        },
      },
    );
  };

  const updateSemesterEndDate = async (value: string | null) => {
    setSemesterDateMessage("");
    try {
      await saveSemesterEndDate(value);
      setSemesterDateMessage(value ? "Semester end date saved." : "Semester end date cleared.");
    } catch {
      setSemesterDateMessage("We couldn’t save that date. Try again.");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        <header className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              {classic ? "Semester map" : format(new Date(), "EEEE, MMMM d")}
            </p>
            <h1
              className={
                classic
                  ? "text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
                  : "font-serif-display text-4xl tracking-tight text-foreground sm:text-5xl"
              }
            >
              {classic ? "See the busy weeks before they arrive." : "Let’s make today feel doable."}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {classic
                ? "UniMate maps deadline density from your syllabus. It shows when work clusters—it does not pretend to know how difficult your assignments are."
                : "Your next step, this week, and a little help when you need it."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/planner"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:brightness-95"
            >
              <Upload className="h-4 w-4" /> Upload syllabus
            </Link>
            {proLoading ? (
              <span className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Checking Companion
                access
              </span>
            ) : proError ? (
              <span className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-muted-foreground">
                <Puzzle className="h-4 w-4" aria-hidden="true" /> Companion status unavailable
              </span>
            ) : !isPro ? (
              <Link
                to="/upgrade"
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-primary/50 bg-primary/10 px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-primary/20"
              >
                <Puzzle className="h-4 w-4 text-primary" aria-hidden="true" /> Upgrade to unlock
                Companion
              </Link>
            ) : companionInstalled ? (
              <span className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#F5C518]/45 bg-[#F5C518]/10 px-4 py-2.5 text-sm font-semibold text-foreground">
                <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" /> Companion
                installed
              </span>
            ) : storeUrl ? (
              <a
                href={storeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground transition hover:border-primary/60 hover:bg-[#F5C518]/10"
              >
                <Puzzle className="h-4 w-4 text-primary" aria-hidden="true" /> Add Browser Companion
              </a>
            ) : (
              <a
                href="/companion-setup"
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground transition hover:border-primary/60 hover:bg-[#F5C518]/10"
              >
                <Puzzle className="h-4 w-4 text-primary" aria-hidden="true" /> Set up Browser
                Companion
              </a>
            )}
          </div>
        </header>

        {loading ? (
          <div className="space-y-5" role="status" aria-live="polite">
            <span className="sr-only">Loading your semester…</span>
            <div className="h-56 animate-pulse rounded-3xl border border-border/60 bg-card/70" />
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
              <div className="h-72 animate-pulse rounded-3xl border border-border/60 bg-card/70" />
              <div className="h-72 animate-pulse rounded-3xl border border-border/60 bg-card/70" />
            </div>
          </div>
        ) : loadError ? (
          // A failed fetch must never masquerade as an empty semester — the
          // onboarding empty state would read as deleted data.
          <div className="grid min-h-[30rem] place-items-center rounded-3xl border border-border/60 bg-card/70">
            <div className="max-w-md px-6 text-center">
              <p className="text-sm font-semibold text-foreground">
                We couldn't load your semester right now.
              </p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground" role="alert">
                We haven’t changed your saved work. Check your connection, then try loading again.
              </p>
              <button
                type="button"
                onClick={() => {
                  void coursesQuery.refetch();
                  void assignmentsQuery.refetch();
                }}
                className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:brightness-95"
              >
                Try again
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {!classic && courses.length === 0 && (
              <SemesterStart
                courseCount={courses.length}
                deadlineCount={assignments.length}
                completedCount={dailyBrief.completedCount}
              />
            )}
            {classic && courses.length === 0 && (
              <section className="rounded-3xl border border-[#F5C518]/40 bg-[#F5C518]/10 p-5 sm:p-6">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                  Your first 10 minutes
                </p>
                <h2 className="mt-2 text-xl font-semibold text-foreground">
                  Start with one useful win.
                </h2>
                <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                  Upload a syllabus to build your timeline, or explore UniMate while you wait for
                  classes to begin.
                </p>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <Link
                    to="/planner"
                    className="flex min-h-16 items-center gap-3 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    <Upload className="h-5 w-5" /> Build my timeline
                  </Link>
                  <Link
                    to="/ask"
                    className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-background px-4 py-3 text-sm font-semibold text-foreground transition hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <MessageCircleQuestion className="h-5 w-5 text-primary" /> Ask a study question
                  </Link>
                  <Link
                    to="/notes"
                    className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-background px-4 py-3 text-sm font-semibold text-foreground transition hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <NotebookPen className="h-5 w-5 text-primary" /> Capture my first note
                  </Link>
                </div>
              </section>
            )}

            {courses.length > 0 && (
              <section
                aria-labelledby="today-heading"
                className="overflow-hidden rounded-3xl border border-[#F5C518]/45 bg-card shadow-[var(--shadow-card)]"
              >
                <div className="grid gap-0 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,0.8fr)]">
                  <div className="p-5 sm:p-7">
                    <div className="flex items-center gap-2">
                      <LogoMark className="h-7 w-7" />
                      <p
                        id="today-heading"
                        className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground"
                      >
                        {classic ? "Today" : "Your next step"}
                      </p>
                    </div>
                    {dailyBrief.focus ? (
                      <>
                        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                          {dailyBrief.focus.name}
                        </h2>
                        <p className="mt-2 text-sm text-muted-foreground">
                          {dailyBrief.focus.course?.name || "Your course"} ·{" "}
                          {format(new Date(dailyBrief.focus.due_at), "EEE, MMM d")}
                          {dailyBrief.overdue.includes(dailyBrief.focus)
                            ? " · Past due"
                            : dailyBrief.dueToday.includes(dailyBrief.focus)
                              ? " · Due today"
                              : ` · ${dueInLabel(dailyBrief.focus.due_at)}`}
                        </p>
                        <div className="mt-5 flex flex-wrap gap-2">
                          <a
                            href={`${askJourneyHref(
                              `Help me get started on ${dailyBrief.focus.name} for ${dailyBrief.focus.course?.name || "my course"}, due ${format(new Date(dailyBrief.focus.due_at), "MMMM d, yyyy")}. Ask me for the assignment instructions if you need them, then help me choose a manageable first step.`,
                              dailyBrief.focus.course_id,
                            )}&assignment=${encodeURIComponent(dailyBrief.focus.name)}`}
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:brightness-95"
                          >
                            <Sparkles className="h-4 w-4" /> Help me start
                          </a>
                          <button
                            type="button"
                            onClick={() => handleToggleAssignment(dailyBrief.focus!)}
                            disabled={toggleAssignment.isPending}
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition hover:border-primary/50 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" /> Mark done
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-foreground">
                          {assignments.length
                            ? "You’re clear for now."
                            : "Your next step will land here."}
                        </h2>
                        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
                          {assignments.length
                            ? "Nothing unfinished is on your saved timeline. Ask a question, capture a note, or enjoy the breathing room."
                            : "Upload a syllabus to fill in your semester, or add a deadline below."}
                        </p>
                      </>
                    )}
                    {completionMessage && (
                      <p
                        className="mt-4 text-sm font-medium text-foreground"
                        role="status"
                        aria-live="polite"
                      >
                        {completionMessage}
                      </p>
                    )}
                    <form action="/ask" method="get" className="mt-6" role="search">
                      <label htmlFor="home-ask" className="sr-only">
                        Ask UniMate about your semester
                      </label>
                      <div className="flex items-center gap-2 rounded-2xl border border-border bg-background p-1.5 pl-4 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20">
                        <MessageCircleQuestion
                          className="h-4 w-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <input
                          id="home-ask"
                          name="prompt"
                          required
                          maxLength={4000}
                          placeholder="Ask about your classes… “When is my next exam?”"
                          className="min-h-10 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
                        />
                        <button
                          type="submit"
                          className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl bg-foreground px-3.5 text-sm font-semibold text-background transition hover:opacity-90"
                        >
                          Ask <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </form>
                  </div>
                  <div className="border-t border-border/60 bg-[#F5C518]/10 p-5 sm:p-7 lg:border-l lg:border-t-0">
                    <h3 className="text-sm font-semibold text-foreground">At a glance</h3>
                    <dl className="mt-4 grid grid-cols-3 gap-2 lg:grid-cols-1">
                      <DailyStat label="Due today" value={dailyBrief.dueToday.length} />
                      <DailyStat label="Next 7 days" value={thisWeekItems.length} />
                      <DailyStat label="Past due" value={dailyBrief.overdue.length} />
                    </dl>
                    {dailyBrief.totalCount > 0 && (
                      <div className="mt-5">
                        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                          <span>Semester progress</span>
                          <span>
                            {dailyBrief.completedCount} of {dailyBrief.totalCount} done
                          </span>
                        </div>
                        <div
                          className="mt-2 h-2 overflow-hidden rounded-full bg-background"
                          role="progressbar"
                          aria-label="Semester deadline progress"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={progressPercent}
                        >
                          <div
                            className="h-full rounded-full bg-primary transition-[width] duration-500"
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            <SavedAssignments />

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
              <div className="space-y-5">
                {courses.length > 0 && (
                  <section
                    aria-labelledby="this-week-heading"
                    className="rounded-3xl border border-border/60 bg-card/80 p-5 shadow-[var(--shadow-card)] sm:p-6"
                  >
                    <div className="mb-4 flex items-end justify-between gap-3">
                      <div>
                        <h2
                          id="this-week-heading"
                          className="text-lg font-semibold text-foreground"
                        >
                          Coming up this week
                        </h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Everything due in the next 7 days.
                        </p>
                      </div>
                      {dailyBrief.overdue.length > 0 && (
                        <span className="rounded-full bg-orange-500/10 px-2.5 py-1 text-xs font-semibold text-orange-700 dark:text-orange-300">
                          {dailyBrief.overdue.length} past due
                        </span>
                      )}
                    </div>
                    {thisWeekItems.length === 0 ? (
                      <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                        Nothing due in the next 7 days.
                        {dailyBrief.upcoming[0]
                          ? ` Next up: ${dailyBrief.upcoming[0].name} on ${format(new Date(dailyBrief.upcoming[0].due_at), "MMM d")}.`
                          : ""}
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {thisWeekItems.map((item) => (
                          <li key={item.id}>
                            <DeadlineRow
                              item={item}
                              onToggle={handleToggleAssignment}
                              onRemove={handleRemoveAssignment}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}

                <section className="rounded-3xl border border-border/60 bg-card/80 p-5 shadow-[var(--shadow-card)] sm:p-6">
                  <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <h2 className="text-lg font-semibold text-foreground">Full semester</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Every saved date in order. Breaks and no-class days are marked, not counted.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Filter className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      <select
                        value={courseFilter}
                        onChange={(event) => setCourseFilter(event.target.value)}
                        aria-label="Filter semester by course"
                        className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                      >
                        <option value="all">All courses</option>
                        {courses.map((course) => (
                          <option key={course.id} value={course.id}>
                            {course.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={typeFilter}
                        onChange={(event) =>
                          setTypeFilter(event.target.value as AcademicItemType | "all")
                        }
                        aria-label="Filter semester by item type"
                        className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                      >
                        <option value="all">All item types</option>
                        {Object.entries(itemTypeLabels).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {weeks.some((week) => week.pressure > 0) && (
                    <div className="mb-5">
                      <p className="mb-2 text-xs font-medium text-muted-foreground">
                        Busy weeks at a glance. Tap a week to plan it.
                      </p>
                      <div className="overflow-x-auto pb-2">
                        <div className="grid min-w-max grid-flow-col auto-cols-[52px] gap-1.5">
                          {weeks.map((week) => (
                            <button
                              key={week.id}
                              type="button"
                              onClick={() => setSelectedWeekId(week.id)}
                              aria-label={`${week.label}: ${week.pressure} deadlines, ${pressureLabels[week.level]}`}
                              aria-pressed={selectedWeek?.id === week.id}
                              className={`min-h-16 rounded-xl border p-1.5 text-left transition hover:-translate-y-0.5 ${pressureStyles[week.level]} ${selectedWeek?.id === week.id ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}`}
                            >
                              <span className="block text-[10px] font-medium opacity-70">
                                {week.shortLabel}
                              </span>
                              <span className="mt-1.5 block text-lg font-bold">
                                {week.pressure}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                      {selectedWeek && (
                        <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-border/60 bg-background/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                              {selectedWeek.label}
                              {selectedWeek.id === currentWeekId ? " · this week" : ""}
                            </p>
                            <p className="mt-1 text-sm font-medium text-foreground">
                              {describePressureWeek(selectedWeek)}
                            </p>
                          </div>
                          <a
                            href={askJourneyHref(
                              `Help me plan the week of ${selectedWeek.label}. My saved deadlines for this week are: ${
                                selectedWeek.items
                                  .filter((item) => !item.completed && !isBreakItem(item))
                                  .map(
                                    (item) =>
                                      `${item.name} (${item.course?.name || "course"}), due ${format(new Date(item.due_at), "MMM d")}`,
                                  )
                                  .join("; ") || "none"
                              }. Ask about my available time before suggesting a schedule.`,
                            )}
                            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:border-primary/50"
                          >
                            Plan this week <ChevronRight className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
                    {filteredItems.length === 0 ? (
                      <EmptyTimeline />
                    ) : (
                      filteredItems.map((item, index) => {
                        const due = new Date(item.due_at);
                        const previous = filteredItems[index - 1];
                        const newMonth =
                          !previous ||
                          format(new Date(previous.due_at), "MMMM yyyy") !==
                            format(due, "MMMM yyyy");
                        return (
                          <div key={item.id}>
                            {newMonth && (
                              <p className="pb-1.5 pt-3 text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground first:pt-0">
                                {format(due, "MMMM yyyy")}
                              </p>
                            )}
                            <DeadlineRow
                              item={item}
                              onToggle={handleToggleAssignment}
                              onRemove={handleRemoveAssignment}
                            />
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              </div>

              <aside className="space-y-5">
                <section
                  id="course-setup"
                  tabIndex={-1}
                  aria-labelledby="course-setup-heading"
                  className="scroll-mt-24 rounded-3xl border border-border/60 bg-card/80 p-5 shadow-[var(--shadow-card)]"
                >
                  <h2 id="course-setup-heading" className="font-semibold text-foreground">
                    Your classes
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    With a syllabus on file, UniMate can answer about grading, policies, and what
                    each exam covers.
                  </p>
                  <div className="mt-4 space-y-2">
                    {courses.length === 0 && (
                      <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                        No classes yet. Upload a syllabus or add one below.
                      </p>
                    )}
                    {courses.map((course) => {
                      const openCount = pressureItems.filter(
                        (item) =>
                          item.course_id === course.id && !item.completed && !isBreakItem(item),
                      ).length;
                      const hasSyllabus = Boolean(course.syllabus_context?.trim());
                      return (
                        <div
                          key={course.id}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-background px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {course.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {openCount} open
                              {" · "}
                              {hasSyllabus ? (
                                <span className="text-foreground">Syllabus on file</span>
                              ) : (
                                <Link
                                  to="/planner"
                                  className="font-semibold text-foreground underline underline-offset-2"
                                >
                                  Add syllabus
                                </Link>
                              )}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveCourse(course.id, course.name)}
                            aria-label={`Delete ${course.name}`}
                            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <details className="group mt-4">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-foreground">
                      <Plus className="h-4 w-4 text-primary" aria-hidden="true" /> Add a class
                      without a syllabus
                    </summary>
                    <div className="mt-2 space-y-2">
                      <input
                        value={courseName}
                        onChange={(event) => setCourseName(event.target.value)}
                        placeholder="Course name"
                        aria-label="Course name"
                        className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                      />
                      <input
                        value={courseCode}
                        onChange={(event) => setCourseCode(event.target.value)}
                        placeholder="Course code (optional)"
                        aria-label="Course code"
                        className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={addNewCourse}
                        disabled={!courseName.trim() || addCourse.isPending}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 text-sm font-semibold text-foreground disabled:opacity-45"
                      >
                        <Plus className="h-4 w-4" /> Add course
                      </button>
                    </div>
                  </details>
                  {formMessage && (
                    <p className="mt-3 text-xs text-muted-foreground" role="status">
                      {formMessage}
                    </p>
                  )}
                </section>

                <section
                  id="deadline-setup"
                  tabIndex={-1}
                  aria-labelledby="deadline-setup-heading"
                  className="scroll-mt-24 rounded-3xl border border-border/60 bg-card/80 p-5 shadow-[var(--shadow-card)]"
                >
                  <div className="mb-4 flex items-center gap-2">
                    <Plus className="h-4 w-4 text-primary" />
                    <h2 id="deadline-setup-heading" className="font-semibold text-foreground">
                      Add a deadline
                    </h2>
                  </div>
                  {courses.length === 0 && (
                    <p className="mb-4 text-sm text-muted-foreground">
                      First,{" "}
                      <a
                        href="#course-setup"
                        className="font-medium text-foreground underline underline-offset-4"
                      >
                        add your class
                      </a>{" "}
                      so this deadline has a home.
                    </p>
                  )}
                  <div className="space-y-2.5">
                    <input
                      value={assignmentName}
                      onChange={(event) => setAssignmentName(event.target.value)}
                      placeholder="Assignment, exam, or project"
                      aria-label="Deadline name"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                    />
                    <select
                      value={assignmentCourseId}
                      onChange={(event) => setAssignmentCourseId(event.target.value)}
                      aria-label="Deadline course"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                    >
                      <option value="">Choose course</option>
                      {courses.map((course) => (
                        <option key={course.id} value={course.id}>
                          {course.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={assignmentDue}
                      onChange={(event) => setAssignmentDue(event.target.value)}
                      aria-label="Deadline date"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={addNewAssignment}
                      disabled={
                        !assignmentName.trim() ||
                        !assignmentCourseId ||
                        !assignmentDue ||
                        addAssignment.isPending
                      }
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-45"
                    >
                      {addAssignment.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4" />
                      )}{" "}
                      Add deadline
                    </button>
                  </div>
                </section>

                <section className="rounded-3xl border border-border/60 bg-card/80 p-5 shadow-[var(--shadow-card)]">
                  <div className="mb-2 flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
                    <h2 className="font-semibold text-foreground">Last day of the semester</h2>
                  </div>
                  {semesterEndDate ? (
                    <p className="text-sm font-medium text-foreground">
                      {formatSemesterEndDate(semesterEndDate)}
                    </p>
                  ) : (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Add it to see a countdown across UniMate.
                    </p>
                  )}
                  <form
                    className="mt-3 space-y-2.5"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void updateSemesterEndDate(semesterEndInput);
                    }}
                  >
                    <label htmlFor="semester-end-date" className="sr-only">
                      Final day of semester
                    </label>
                    <input
                      id="semester-end-date"
                      type="date"
                      value={semesterEndInput}
                      min={format(new Date(), "yyyy-MM-dd")}
                      onChange={(event) => setSemesterEndInput(event.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={!semesterEndInput || semesterDateSaving}
                        className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-45"
                      >
                        {semesterDateSaving ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-label="Saving" />
                        ) : semesterEndDate ? (
                          "Update date"
                        ) : (
                          "Save date"
                        )}
                      </button>
                      {semesterEndDate && (
                        <button
                          type="button"
                          disabled={semesterDateSaving}
                          onClick={() => void updateSemesterEndDate(null)}
                          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-background px-3 py-2.5 text-sm font-semibold text-foreground disabled:opacity-45"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </form>
                  {semesterDateMessage && (
                    <p
                      className="mt-3 text-xs text-muted-foreground"
                      role="status"
                      aria-live="polite"
                    >
                      {semesterDateMessage}
                    </p>
                  )}
                </section>

                <div className="flex justify-center">
                  <ExperienceSwitch />
                </div>
              </aside>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function dueInLabel(dueAt: string): string {
  const days = differenceInCalendarDays(new Date(dueAt), new Date());
  if (days <= 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days`;
}

function DeadlineRow({
  item,
  onToggle,
  onRemove,
}: {
  item: PressureItem;
  onToggle: (item: PressureItem) => void;
  onRemove: (item: PressureItem) => void;
}) {
  const due = new Date(item.due_at);
  if (isBreakItem(item)) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-border/70 px-3.5 py-2.5 text-muted-foreground">
        <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-sm">{item.name}</p>
        <span className="shrink-0 text-xs">{format(due, "EEE, MMM d")}</span>
      </div>
    );
  }
  const overdue = !item.completed && isBefore(due, startOfDay(new Date()));
  return (
    <div
      className={`flex items-center gap-2 rounded-2xl border border-border/50 bg-background/60 p-2 pr-1 ${item.completed ? "opacity-55" : ""}`}
    >
      <button
        type="button"
        onClick={() => onToggle(item)}
        aria-label={item.completed ? `Mark ${item.name} incomplete` : `Mark ${item.name} complete`}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        {item.completed ? (
          <CheckCircle2 className="h-5 w-5 text-primary" />
        ) : (
          <Circle className="h-5 w-5" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p
            className={`text-sm font-semibold text-foreground ${item.completed ? "line-through" : ""}`}
          >
            {item.name}
          </p>
          <span className="rounded-full bg-[#F5C518] px-2 py-0.5 text-[10px] font-semibold text-[#1a1a1a]">
            {itemTypeLabels[item.itemType]}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {item.course?.name || "Unknown course"} · {format(due, "EEE, MMM d")}
          {overdue ? " · Past due" : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onRemove(item)}
        aria-label={`Delete ${item.name}`}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

function DailyStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-[#F5C518]/25 bg-background/75 p-3">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-bold text-foreground">{value}</dd>
    </div>
  );
}

function EmptyTimeline() {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-secondary/25 p-8 text-center">
      <CalendarDays className="mx-auto h-7 w-7 text-muted-foreground" />
      <p className="mt-3 text-sm font-medium text-foreground">Your semester timeline is empty.</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Upload a syllabus or add a deadline manually.
      </p>
    </div>
  );
}
