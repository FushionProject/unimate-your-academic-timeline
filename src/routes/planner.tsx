import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { Upload, FileText, Sparkles, Loader2 } from "lucide-react";
import { parseSyllabus, SyllabusParseError } from "../functions/parse-syllabus";
import { extractPdfText } from "../lib/pdf";
import { extractDocxText } from "../lib/docx";
import { ProtectedRoute } from "../components/protected-route";
import { createSyllabusResultId, syllabusResultStorageKey } from "../lib/syllabus-results";
import { useAuth } from "../lib/auth-context";
import { LogoMark } from "../components/logo-mark";
import { removeBrowserStorage, writeBrowserStorage } from "../lib/browser-storage";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const DOCX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const Route = createFileRoute("/planner")({
  component: PlannerRoute,
});

function PlannerRoute() {
  const { user } = useAuth();
  return (
    <ProtectedRoute>
      <Planner key={user?.id ?? "signed-out"} />
    </ProtectedRoute>
  );
}

function TabButton({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
        active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function Planner() {
  const { user } = useAuth();
  const [tab, setTab] = useState<"upload" | "text">("upload");
  const [filename, setFilename] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fileText, setFileText] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [extractingFile, setExtractingFile] = useState(false);
  const [fileError, setFileError] = useState("");
  const [processingError, setProcessingError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const latestFileRead = useRef(0);
  const parseInFlight = useRef(false);
  const activeRequest = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const navigate = useNavigate();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      latestFileRead.current += 1;
      activeRequest.current?.abort();
    };
  }, []);

  const handleSyllabusFile = async (file: File) => {
    if (parseInFlight.current) return;
    const readId = ++latestFileRead.current;
    setFileText("");
    setFilename(null);
    setExtractingFile(false);
    setProcessingError("");
    const extension = file.name.toLowerCase().split(".").pop();
    const isPdf = file.type === "application/pdf" || extension === "pdf";
    const isDocx = file.type === DOCX_MIME_TYPE || extension === "docx";
    if (!isPdf && !isDocx) {
      setFileError("Choose a PDF or DOCX Word file.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError("That file is larger than 10 MB. Try a smaller file or paste its text instead.");
      return;
    }
    setFilename(file.name);
    setFileError("");
    setFileText("");
    setExtractingFile(true);
    try {
      const text = isPdf ? await extractPdfText(file) : await extractDocxText(file);
      if (readId !== latestFileRead.current) return;
      if (!text) {
        setFileError(
          isPdf
            ? "Couldn't find any text in that PDF — it may be a scanned image."
            : "Couldn't find any syllabus text in that Word file.",
        );
      } else {
        setFileText(text);
      }
    } catch (error) {
      if (readId !== latestFileRead.current) return;
      console.error("Error reading syllabus file:", error);
      setFileError(
        error instanceof Error ? error.message : "Failed to read that file. Please try another.",
      );
    } finally {
      if (readId === latestFileRead.current) setExtractingFile(false);
    }
  };

  const handleMapSemester = async () => {
    const syllabusText = tab === "upload" ? fileText : pastedText;
    if (!user || parseInFlight.current || extractingFile || !syllabusText.trim()) {
      return;
    }

    const resultId = createSyllabusResultId();
    const storageKey = syllabusResultStorageKey(user.id, resultId);
    if (!storageKey) return;
    if (!writeBrowserStorage(() => sessionStorage, storageKey, "{}")) {
      setProcessingError(
        "Your browser couldn’t keep a review draft. Allow browser storage, then try again. Your syllabus is still here.",
      );
      return;
    }
    removeBrowserStorage(() => sessionStorage, storageKey);
    parseInFlight.current = true;
    const request = new AbortController();
    activeRequest.current = request;
    const isCurrent = () =>
      mounted.current && activeRequest.current === request && !request.signal.aborted;
    setLoading(true);
    setProcessingError("");
    try {
      const result = await parseSyllabus(
        { syllabusText },
        { expectedUserId: user.id, signal: request.signal },
      );
      if (!isCurrent()) return;
      const stored = writeBrowserStorage(
        () => sessionStorage,
        storageKey,
        JSON.stringify({ userId: user.id, items: result.items, syllabusText }),
      );
      if (!stored) {
        setProcessingError(
          "Your timeline was read, but this browser couldn’t keep the review draft. Free some browser storage and try again. Your syllabus is still here.",
        );
        return;
      }
      navigate({
        to: "/results",
        search: { resultId },
      });
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof SyllabusParseError) {
        setProcessingError(error.message);
      } else {
        setProcessingError(
          "UniMate couldn't build the timeline right now. Your extracted syllabus is still ready—please try again.",
        );
      }
    } finally {
      parseInFlight.current = false;
      if (mounted.current && activeRequest.current === request) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-20">
        <div className="mb-8 text-center">
          <LogoMark className="mx-auto mb-5 h-12 w-12" />
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
            YOUR SEMESTER, ONE CLASS AT A TIME
          </p>
          <h1 className="mb-3 font-serif-display text-4xl tracking-tight text-foreground sm:text-5xl">
            Let’s turn your syllabus into a plan.
          </h1>
          <p className="text-muted-foreground">
            Bring one class to start. UniMate finds the dates; you check them before they appear in
            Today.
          </p>
        </div>

        <ol
          className="mx-auto mb-8 flex max-w-lg items-center justify-between gap-2 text-xs text-muted-foreground"
          aria-label="Syllabus setup progress"
        >
          <li className="flex items-center gap-2 font-semibold text-foreground" aria-current="step">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-primary">1</span> Add
            syllabus
          </li>
          <li className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-full border border-border">
              2
            </span>{" "}
            Review dates
          </li>
          <li className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-full border border-border">
              3
            </span>{" "}
            Find your focus
          </li>
        </ol>

        <div className="relative">
          <div
            aria-hidden
            className="absolute -inset-8 rounded-[2rem] opacity-40 blur-3xl -z-10 animate-pulse-glow"
            style={{ background: "var(--gradient-primary)" }}
          />
          <div
            aria-hidden
            className="absolute -inset-px rounded-3xl -z-10 opacity-80"
            style={{
              background: "var(--gradient-primary)",
            }}
          />
          <div className="relative rounded-3xl border border-border/60 bg-card/90 backdrop-blur-xl p-2 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-1 rounded-2xl bg-secondary/60 p-1">
              <TabButton
                active={tab === "upload"}
                disabled={loading}
                onClick={() => {
                  if (!loading) setTab("upload");
                }}
              >
                <Upload className="h-3.5 w-3.5" /> Upload PDF or Word
              </TabButton>
              <TabButton
                active={tab === "text"}
                disabled={loading}
                onClick={() => {
                  if (!loading) setTab("text");
                }}
              >
                <FileText className="h-3.5 w-3.5" /> Paste text
              </TabButton>
            </div>

            <div className="p-4 sm:p-6">
              {tab === "upload" ? (
                <div>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label="Choose or drop a syllabus PDF or DOCX Word file"
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) handleSyllabusFile(f);
                    }}
                    aria-disabled={loading}
                    onClick={() => {
                      if (!loading) inputRef.current?.click();
                    }}
                    onKeyDown={(event) => {
                      if (!loading && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        inputRef.current?.click();
                      }
                    }}
                    className={`group relative cursor-pointer rounded-2xl border-2 border-dashed transition-all ${
                      dragOver
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/60 hover:bg-secondary/40"
                    } px-6 py-12 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2`}
                  >
                    <input
                      ref={inputRef}
                      type="file"
                      disabled={loading}
                      accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      aria-label="Choose syllabus PDF or DOCX Word file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) handleSyllabusFile(f);
                      }}
                    />
                    <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-secondary text-primary group-hover:scale-110 transition-transform">
                      {extractingFile ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <Upload className="h-5 w-5" />
                      )}
                    </div>
                    <p className="mt-4 text-sm font-medium text-foreground">
                      {extractingFile
                        ? "Reading your syllabus…"
                        : filename || "Drop your syllabus file here"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {fileText
                        ? `${fileText.length.toLocaleString()} characters extracted`
                        : "or click to browse"}
                    </p>
                  </div>
                  {fileError && (
                    <p className="mt-3 text-sm text-destructive" role="alert">
                      {fileError}
                    </p>
                  )}
                  {!fileText && !extractingFile && !fileError && (
                    <p className="mt-3 text-center text-xs text-muted-foreground">
                      PDF and DOCX files are read on this device. Scanned or image-only files may
                      need pasted text instead.
                    </p>
                  )}
                </div>
              ) : (
                <textarea
                  value={pastedText}
                  onChange={(event) => setPastedText(event.target.value)}
                  disabled={loading}
                  placeholder="Paste your syllabus text here…"
                  aria-label="Syllabus text"
                  className="w-full h-48 rounded-xl border border-border bg-secondary/40 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                />
              )}

              <button
                onClick={handleMapSemester}
                disabled={
                  loading || extractingFile || !(tab === "upload" ? fileText : pastedText).trim()
                }
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed bg-[#F5C518] text-[#1a1a1a]"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Building your timeline…
                  </>
                ) : (
                  "Review timeline"
                )}
                {!loading && <Sparkles className="h-4 w-4" />}
              </button>

              {processingError && (
                <p
                  className="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-center text-sm text-destructive"
                  role="alert"
                >
                  {processingError}
                </p>
              )}

              <p className="mt-3 text-center text-xs text-muted-foreground">
                Next step: review the timeline, then save the items to your{" "}
                <span className="font-medium text-foreground">Dashboard</span>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
