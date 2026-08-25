import { api } from "../client";

export interface RegisterPayload {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  // BACKEND HANDOFF: keep this union synchronized with the role values returned by Node.js.
  role: "member" | "president" | "secretary" | "custodian" | "provost";
  section?: "bass" | "tenor" | "alto" | "soprano" | null;
  date_joined: string;
  avatar?: string | null;
}

export const authService = {
  // BACKEND HANDOFF: keep these paths and response shapes aligned with the Node.js API.
  // Registration returns the created user; login returns a session token plus the user.
  // BACKEND HANDOFF: return a token when using bearer sessions, or omit it when the Node.js
  // backend sets an httpOnly cookie. Both modes let registration continue into section setup.
  register: (data: RegisterPayload) =>
    api.post<{ token?: string; user: AuthUser }>("/auth/register/", data),
  login: (data: LoginPayload) => api.post<{ token: string; user: AuthUser }>("/auth/login/", data),

  // BACKEND HANDOFF: /auth/me/ should validate the bearer token and return the current user.
  me: () => api.get<AuthUser>("/auth/me/"),
  // BACKEND HANDOFF: invalidate the token/session on the Node.js side when logout is called.
  logout: () => api.post("/auth/logout/"),

  setSection: (section: string) => api.post("/auth/section/", { section }),
  updateProfile: (data: { full_name?: string; phone?: string; section?: string }) =>
    api.patch<AuthUser>("/accounts/profile/", data),
};
