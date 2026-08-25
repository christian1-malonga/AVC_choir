export const BASE_URL = "";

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

// BACKEND HANDOFF: replace this local mock request layer with the real Node.js HTTP client.
// Keep the api.get/post/put/patch/delete signatures stable so auth services and screens do not change.
// The real client must add `Authorization: Bearer <token>` for protected requests and normalize
// non-2xx responses into an error shape the auth screens can display.
async function request<T>(method: string, url: string, data?: unknown): Promise<ApiResponse<T>> {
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

export const api = {
  get: <T>(url: string, _config?: unknown) => request<T>("GET", url),
  post: <T>(url: string, data?: unknown, _config?: unknown) => request<T>("POST", url, data),
  put: <T>(url: string, data?: unknown, _config?: unknown) => request<T>("PUT", url, data),
  patch: <T>(url: string, data?: unknown, _config?: unknown) => request<T>("PATCH", url, data),
  delete: <T>(url: string, _config?: unknown) => request<T>("DELETE", url),
};

// BACKEND HANDOFF: switch this flag only when the real API is ready; no backend is connected here.
export const MOCK_MODE = true;
