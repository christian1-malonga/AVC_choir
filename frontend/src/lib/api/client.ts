/**
 * Address of the Node.js API (see ../backend). Empty = same origin: in development the Vite proxy
 * forwards /auth, /choir, /music… to http://127.0.0.1:4000.
 * VITE_DEMO_MODE=true answers every request from the mock data below (static demo, no server).
 */
export const BASE_URL: string = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
export const MOCK_MODE = import.meta.env.VITE_DEMO_MODE === "true";

type ApiResponse<T> = { data: T; status: number; statusText?: string };

const demoUser = {
  id: "demo-user",
  full_name: "Alex Morgan",
  email: "demo@avc.local",
  phone: "+1 555 0100",
  // FRONTEND DEMO: any credentials are accepted while MOCK_MODE is true.
  // A new demo user starts as a member with no section so login and sign-up both
  // follow the real onboarding order: choose a section, then open MemberDashboard.
  role: "member",
  section: null,
};

const mockData: Record<string, unknown> = {
  "/analytics/stats/": {
    total_members: 84,
    active_members: 76,
    attendance_rate: 92,
    total_debt: 1240,
    monthly_attendance: [
      { month: "Jan", attendance: 88 },
      { month: "Feb", attendance: 91 },
      { month: "Mar", attendance: 94 },
      { month: "Apr", attendance: 92 },
    ],
  },
  "/auth/roles/": ["member", "president", "secretary", "custodian"],
  "/members/": [
    {
      id: "m-001",
      full_name: "Alex Morgan",
      email: "alex@avc.local",
      section: "soprano",
      role: "president",
      status: "active",
    },
    {
      id: "m-002",
      full_name: "Jordan Lee",
      email: "jordan@avc.local",
      section: "tenor",
      role: "member",
      status: "active",
    },
    {
      id: "m-003",
      full_name: "Sam Rivera",
      email: "sam@avc.local",
      section: "alto",
      role: "member",
      status: "active",
    },
  ],
  "/notifications/": [
    {
      id: "n-001",
      title: "Welcome to AVC",
      message: "Your local demo workspace is ready.",
      type: "ANNOUNCEMENT",
      is_read: false,
      created_at: new Date().toISOString(),
    },
  ],
  "/music/": [
    {
      id: "song-001",
      title: "Amazing Grace",
      composer: "Traditional",
      category: "Anthem",
      duration: "04:12",
    },
    {
      id: "song-002",
      title: "Be Thou My Vision",
      composer: "Traditional",
      category: "Worship",
      duration: "03:48",
    },
  ],
  "/receipts/": [],
  "/voice-notes/": [],
  "/documents/": [],
  "/audit-logs/": [],
  "/debts/my/": {
    id: "debt-demo",
    user_name: demoUser.full_name,
    total_absence_debt: 240,
    total_late_debt: 200,
    total_paid: 800,
    total_debt: 440,
    updated_at: new Date().toISOString(),
    details: [],
  },
  "/choir/attendance/my/": {
    present_count: 76,
    absent_count: 8,
    late_count: 0,
    total_sessions: 84,
    percentage: 90.5,
    history: [],
  },
  "/birthdays/": [],
};

function valueFor(url: string): unknown {
  const key = Object.keys(mockData).find(
    (candidate) => url === candidate || url.startsWith(candidate),
  );
  return key ? mockData[key] : [];
}

function persistUser(user: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("avc_user", JSON.stringify(user));
  } catch {
    /* local mock storage is optional */
  }
}

/** Demo mode: answers every request from the local mock data. */
async function mockRequest<T>(method: string, url: string, data?: unknown): Promise<ApiResponse<T>> {
  if (url.includes("/auth/login/") || url.includes("/auth/register/")) {
    // FRONTEND DEMO: this branch intentionally accepts any email and password.
    // BACKEND HANDOFF: replace only this mock branch with real Node.js requests.
    persistUser(demoUser);
    return { data: { user: demoUser, token: "mock-token" } as T, status: 200 };
  }
  if (url.includes("/accounts/profile/")) {
    return { data: { ...demoUser, ...((data as object) || {}) } as T, status: 200 };
  }
  if (method === "DELETE") return { data: { detail: "Deleted locally" } as T, status: 200 };
  if (method === "POST" || method === "PATCH" || method === "PUT")
    return { data: (data ?? { detail: "Saved locally" }) as T, status: 200 };
  return { data: valueFor(url) as T, status: 200 };
}

type RequestConfig = { params?: Record<string, string | number | undefined | null>; headers?: Record<string, string> };

/** Error with an axios-like `response`, so screens can read `err.response.status`; the message is the API's `detail`. */
export class ApiError extends Error {
  response: { status: number; data: unknown };
  constructor(status: number, data: unknown) {
    const detail = data && typeof data === "object" && "detail" in data ? String((data as { detail: unknown }).detail) : "";
    super(detail || `Request failed (${status})`);
    this.response = { status, data };
  }
}

export const authToken = () => (typeof window === "undefined" ? null : window.localStorage.getItem("avc_token"));

/** Real HTTP client for the Node.js API: bearer token, JSON or multipart bodies, readable errors. */
async function httpRequest<T>(method: string, url: string, data?: unknown, config?: RequestConfig): Promise<ApiResponse<T>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(config?.params ?? {})) if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  const headers: Record<string, string> = {};
  const token = authToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const isForm = typeof FormData !== "undefined" && data instanceof FormData;
  if (data !== undefined && !isForm) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${url}${query.size ? `?${query}` : ""}`, {
      method,
      headers,
      body: data === undefined ? undefined : isForm ? (data as FormData) : JSON.stringify(data),
    });
  } catch {
    throw new ApiError(0, { detail: "Cannot reach the server. Check your connection and try again." });
  }
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body);
  return { data: body as T, status: res.status, statusText: res.statusText };
}

const request = <T>(method: string, url: string, data?: unknown, config?: RequestConfig) =>
  MOCK_MODE ? mockRequest<T>(method, url, data) : httpRequest<T>(method, url, data, config);

export const api = {
  get: <T>(url: string, config?: RequestConfig) => request<T>("GET", url, undefined, config),
  post: <T>(url: string, data?: unknown, config?: RequestConfig) => request<T>("POST", url, data, config),
  put: <T>(url: string, data?: unknown, config?: RequestConfig) => request<T>("PUT", url, data, config),
  patch: <T>(url: string, data?: unknown, config?: RequestConfig) => request<T>("PATCH", url, data, config),
  delete: <T>(url: string, config?: RequestConfig) => request<T>("DELETE", url, undefined, config),
};
