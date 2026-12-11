import { z } from "zod";
import { getAuthHeaders } from "../lib/auth-fetch";

const responseSchema = z.object({
  answer: z.string(),
  webResults: z.array(
    z.object({
      title: z.string(),
      link: z.string(),
      snippet: z.string(),
    }),
  ),
  relatedConcepts: z.array(z.string()).optional(),
  grounding: z.object({ label: z.string(), detail: z.string() }).optional(),
  usage: z.object({ used: z.number(), limit: z.number(), period: z.string() }).optional(),
});

const errorSchema = z.object({
  error: z.string(),
  code: z.string().optional(),
  phase: z.string().optional(),
  retryable: z.boolean().optional(),
});

export class UniMateApiError extends Error {
  status: number;
  code?: string;
  phase?: string;
  retryable: boolean;

  constructor(message: string, status: number, code?: string, phase?: string, retryable?: boolean) {
    super(message);
    this.name = "UniMateApiError";
    this.status = status;
    this.code = code;
    this.phase = phase;
    this.retryable =
      retryable ??
      ![
        "AI_BILLING_UNAVAILABLE",
        "AI_CONFIGURATION_ERROR",
        "AI_NOT_CONFIGURED",
        "AI_REQUEST_REJECTED",
        "QUOTA_EXCEEDED",
        "PRO_REQUIRED",
      ].includes(code || "");
  }
}

type ConversationMessage = {
  role: "user" | "assistant";
  content: string;
};

type AskAccess = { expectedUserId: string; signal?: AbortSignal };

export async function askUniMate(
  data: {
    question: string;
    conversationHistory?: ConversationMessage[];
    classContext?: string[];
    mode?: "normal" | "simpler" | "deeper";
    canvasContext?: string;
    selectedCourseId?: string;
    timezone?: string;
    workspaceId?: string;
  },
  access: AskAccess,
) {
  const {
    question,
    conversationHistory,
    classContext,
    mode = "normal",
    canvasContext,
    selectedCourseId,
    timezone,
    workspaceId,
  } = data;

  // Missing runtime options must fail closed too (not only at the TS boundary).
  const authHeaders = await getAuthHeaders({
    expectedUserId: access?.expectedUserId,
    signal: access?.signal,
  });
  access.signal?.throwIfAborted();
  const response = await fetch("/api/ask-unimate", {
    method: "POST",
    signal: access.signal,
    headers: {
      "Content-Type": "application/json",
      "X-UniMate-Request-Id": crypto.randomUUID(),
      ...authHeaders,
    },
    body: JSON.stringify({
      question,
      conversationHistory,
      classContext,
      mode,
      canvasContext,
      selectedCourseId,
      timezone,
      workspaceId,
    }),
  });

  if (!response.ok) {
    const parsed = errorSchema.safeParse(await response.json().catch(() => null));
    throw new UniMateApiError(
      parsed.success ? parsed.data.error : "UniMate couldn't finish that response.",
      response.status,
      parsed.success ? parsed.data.code : undefined,
      parsed.success ? parsed.data.phase : undefined,
      parsed.success ? parsed.data.retryable : undefined,
    );
  }

  return responseSchema.parse(await response.json());
}

export async function askUniMateAboutScreenshot(
  data: {
    imageBase64: string;
    question: string;
    chatHistory: ConversationMessage[];
    workspaceId?: string;
    conversationId: string;
  },
  access: AskAccess,
): Promise<z.infer<typeof responseSchema>> {
  const authHeaders = await getAuthHeaders({
    expectedUserId: access?.expectedUserId,
    signal: access?.signal,
  });
  access.signal?.throwIfAborted();
  const response = await fetch("/api/analyze-screenshot", {
    method: "POST",
    signal: access.signal,
    headers: {
      "Content-Type": "application/json",
      "X-UniMate-Request-Id": crypto.randomUUID(),
      ...authHeaders,
    },
    body: JSON.stringify(data),
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(result);
    throw new UniMateApiError(
      parsed.success ? parsed.data.error : "UniMate couldn't analyze that screenshot.",
      response.status,
      parsed.success ? parsed.data.code : undefined,
      parsed.success ? parsed.data.phase : undefined,
      parsed.success ? parsed.data.retryable : undefined,
    );
  }
  const parsed = z.object({ answer: z.string().trim().min(1) }).safeParse(result);
  if (!parsed.success) throw new Error("UniMate did not return a complete answer. Try again.");
  return { answer: parsed.data.answer, webResults: [] };
}
