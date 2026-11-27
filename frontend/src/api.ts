// Thin client for the EARIS backend (see the root README.md, "API" section).
// Uses same-origin "/api" (Vite proxies it to http://localhost:8000 in dev, see vite.config.ts).
// Set VITE_API_URL=http://host:8000 to point somewhere else (backend CORS must allow the origin).

const BASE: string = (import.meta.env.VITE_API_URL as string | undefined) ?? "";
const TOKEN_KEY = "earis.token";
export const UNAUTH_EVENT = "earis:unauthorized";

/* -------------------------------------------------------------------------- */
/* Core data types                                                            */
/* -------------------------------------------------------------------------- */
export interface ApiUser {
  id: number;
  email: string;
  name: string;
  avatar_url?: string | null;
}

export interface ApiCapture {
  id: string;
  exam_id: string;
  index: number;
  url: string;
  width: number;
  height: number;
  bytes: number;
  quality: {
    sharpness: number;
    brightness: number;
    score: number;
  };
  created_at: string;
}

export interface ApiAIExplanation {
  summary: string;
  classification_explanation: string;
  segmentation_findings: {
    structure: string;
    finding: string;
    evidence: string;
    caution: string;
  }[];
  relationship: string;
  limitations: string[];
  clinician_review: string;
}

export interface ApiResult {
  classification: string; // "Normal" | "Abnormal"
  confidence: number; // 0‑100
  probabilities: Record<string, number>;
  capture_id: string;
  original_url: string;
  original_full_url?: string;
  heatmap_url: string;
  segmentation_overlay_url?: string | null;
  segmentation_mask_url?: string | null;
  segmentation_evidence?: Record<string, {
    name: string;
    visible: boolean;
    area_ratio: number;
    confidence: number;
    color: number[];
  }> | null;
  segmentation_mock?: boolean;
  model: string;
  mock: boolean; // true => no real model loaded, result is simulated
  email: string | null;
  created_at: string;
  ai_explanation?: ApiAIExplanation | null;
}

/* -------------------------------------------------------------------------- */
/* In‑flight cache for AI explanation requests (prevents duplicate POSTs)    */
/* -------------------------------------------------------------------------- */
const explanationInflight = new Map<
  string,
  Promise<{ explanation: ApiAIExplanation; cached: boolean }>
>();
export function generateAIExplanation(
  examId: string,
): Promise<{ explanation: ApiAIExplanation; cached: boolean }> {
  let p = explanationInflight.get(examId);
  if (!p) {
    p = request<{ explanation: ApiAIExplanation; cached: boolean }>(`/api/exams/${examId}/ai-explanation`, {
      method: "POST",
    }).finally(() => explanationInflight.delete(examId));
    explanationInflight.set(examId, p);
  }
  return p;
}

/* -------------------------------------------------------------------------- */
/* Exam and related types                                                    */
/* -------------------------------------------------------------------------- */
export interface ApiExam {
  id: string;
  status: "open" | "analyzed";
  created_at: string;
  patient: {
    id: string;
    name: string;
    dob: string | null;
    ear: "Left" | "Right";
    notes: string | null;
  };
  capture_count: number;
  selected_capture_id: string | null;
  result: ApiResult | null;
  captures?: ApiCapture[];
  recommended_capture_id?: string | null;
}

export interface DeviceStatus {
  registered: boolean;
  connected: boolean;
  name?: string;
  last_seen?: string | null;
  resolution?: string | null;
  firmware?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Error handling                                                            */
/* -------------------------------------------------------------------------- */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/* -------------------------------------------------------------------------- */
/* Token helpers                                                             */
/* -------------------------------------------------------------------------- */
export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
function setToken(t: string) {
  try {
    localStorage.setItem(TOKEN_KEY, t);
  } catch {
    /* ignore */
  }
}
export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/* -------------------------------------------------------------------------- */
/* Generic request wrapper                                                   */
/* -------------------------------------------------------------------------- */
async function request<T>(path: string, init: RequestInit = {}, authed = true): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token && authed) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers });
  } catch {
    throw new ApiError(0, "Cannot reach the EARIS backend");
  }

  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = ((await res.json()) as { error?: string }).error ?? msg;
    } catch {
      /* not json */
    }
    if (res.status === 401 && token && authed) {
      clearToken();
      window.dispatchEvent(new Event(UNAUTH_EVENT));
    }
    throw new ApiError(res.status, msg);
  }

  return (await res.json()) as T;
}

/* -------------------------------------------------------------------------- */
/* Convenience endpoint wrappers                                            */
/* -------------------------------------------------------------------------- */
export const mediaUrl = (url: string): string => {
  const sep = url.includes("?") ? "&" : "?";
  return `${BASE}${url}${sep}token=${encodeURIComponent(getToken() ?? "")}`;
};

export async function login(email: string, password: string): Promise<ApiUser> {
  const r = await request<{ token: string; user: ApiUser }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setToken(r.token);
  return r.user;
}

export async function register(name: string, email: string, password: string): Promise<ApiUser> {
  const r = await request<{ token: string; user: ApiUser }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
  setToken(r.token);
  return r.user;
}

export const me = () => request<ApiUser>("/api/auth/me");

export const uploadAvatar = (file: File) =>
  request<ApiUser>("/api/auth/avatar", {
    method: "PUT",
    body: file,
    headers: { "Content-Type": file.type || "application/octet-stream" },
  });

export const removeAvatar = () => request<ApiUser>("/api/auth/avatar", { method: "DELETE" });

export async function logout(): Promise<void> {
  try {
    await request("/api/auth/logout", { method: "POST" });
  } catch {
    /* already gone */
  }
  clearToken();
}

/* -------------------------------------------------------------------------- */
/* Examination helpers                                                       */
/* -------------------------------------------------------------------------- */
export const createExam = (p: {
  id: string;
  name: string;
  dob: string;
  ear: "Left" | "Right";
  notes: string;
}) =>
  request<ApiExam>("/api/exams", { method: "POST", body: JSON.stringify({ patient: p }) });

export const listExams = () => request<ApiExam[]>("/api/exams");

export const selectCapture = (examId: string, captureId: string) =>
  request<{ selected_capture_id: string }>(`/api/exams/${examId}/selection`, {
    method: "PUT",
    body: JSON.stringify({ capture_id: captureId }),
  });

export const deviceStatus = () => request<DeviceStatus>("/api/device/status");
export const eventsUrl = (examId: string) => mediaUrl(`/api/exams/${examId}/events`);

/* -------------------------------------------------------------------------- */
/* Analysis (deduplication in React StrictMode)                              */
/* -------------------------------------------------------------------------- */
const inflight = new Map<string, Promise<ApiResult>>();
export function analyze(examId: string, captureId: string): Promise<ApiResult> {
  const key = `${examId}:${captureId}`;
  let p = inflight.get(key);
  if (!p) {
    p = request<ApiResult>(`/api/exams/${examId}/analyze`, {
      method: "POST",
      body: JSON.stringify({ capture_id: captureId }),
    }).finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}
