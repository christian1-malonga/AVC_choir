# AVC Choir — Frontend Authentication Handoff Guide

## 1. Read this first

This repository currently contains a React frontend. The real Node.js backend is **not connected yet**. The code has been prepared so that a backend developer can see exactly where the connection will be added later, but no real authentication request, Google OAuth exchange, database operation, or secret has been implemented in the frontend.

The frontend currently runs in demo mode. In demo mode, a user can type **any email and any password**, click `Sign in`, choose a choir section, and see the existing member dashboard. Registration follows the same onboarding path: the user fills in the form, creates a demo session, chooses a section, and then sees the member dashboard.

> **Current demo path:** `Sign in` or `Create Account` → `Choose your choir section` → `Continue to dashboard` → `frontend/src/components/dashboard/MemberDashboard.tsx`.

In this repository the folder is named `components/dashboard` (singular), and the component is named `MemberDashboard.tsx`. If another branch uses `components/dashboards/memberdashboard`, that branch should keep the same route contract: the dashboard route must render the member dashboard for a user whose role is `member`.

The frontend does **not** use an approval step. There is no approval waiting page, no leadership access-code form, no approval redirect, and no approval-status column in the current auth/member experience.

## 2. What is already implemented in the frontend

| User action | Current frontend behavior | What happens after the real Node.js backend is added |
| --- | --- | --- |
| Email/password sign-in | Any email and password are accepted by the local mock transport. The demo user is a `member` with no section. | React sends `POST /auth/login/`; Node.js validates the credentials and returns a session. |
| Email/password sign-up | The registration form accepts the user’s details, creates a local demo session, and routes to section selection. | React sends `POST /auth/register/`; Node.js creates the account and returns a session or sets an httpOnly cookie. |
| Section selection | The selected section is stored in the local auth context and the user is sent to `/dashboard`. | React sends `POST /auth/section/`; Node.js stores the selected section for the authenticated user. |
| Member dashboard | `/dashboard` renders `MemberDashboard` when `user.role === "member"`. | The same route continues to render `MemberDashboard`, while its service calls load real data. |
| Google sign-in | The button is present below the email/password button and currently shows an informational toast. | The button starts the Node.js Google OAuth flow. |
| Google sign-up | The button is present below `Create Account` and currently shows an informational toast. | The button starts the Node.js Google OAuth flow with a sign-up intent. |

## 3. The frontend files to understand first

Start with these files. The comments beginning with `BACKEND HANDOFF` are deliberate instructions for the future backend developer.

| File | Why it matters | Exact connection point |
| --- | --- | --- |
| `frontend/src/routes/login.tsx` | Renders the email login form and the Google sign-in button. | `handleSubmit()` calls `authService.login()`. The `GoogleAuthButton` callback is the future Google OAuth start point. |
| `frontend/src/routes/register.tsx` | Renders the registration form and the Google sign-up button. | `onSubmit()` calls `authService.register()`, starts the authenticated onboarding flow, and navigates to section selection. |
| `frontend/src/routes/select-section.tsx` | Lets a new or returning user choose `soprano`, `alto`, `tenor`, or `bass`. | `handleContinue()` calls `authService.setSection()` and then navigates to `/dashboard`. |
| `frontend/src/routes/_app.dashboard.tsx` | Chooses which dashboard component to display. | The `switch (user.role)` falls through to `MemberDashboard` for a normal member. |
| `frontend/src/components/dashboard/MemberDashboard.tsx` | The existing member dashboard the user must see. | Its `useEffect()` calls the notification, document, debt, and attendance services. |
| `frontend/src/lib/api/services/auth.ts` | Defines the typed auth methods and API paths. | Add or update auth endpoint methods here instead of writing fetch calls inside JSX. |
| `frontend/src/lib/api/client.ts` | Currently provides mock responses. | Replace the internal `request()` function with the real React-to-Node.js HTTP client here. |
| `frontend/src/lib/auth/context.tsx` | Stores the authenticated user and token/cookie-related client state. | `login()`, `logout()`, and `updateUser()` are the session handoff functions. |
| `frontend/src/routes/_app.tsx` | Protects the application layout and refreshes the session. | `authService.me()` must validate the current Node.js session. |
| `frontend/src/routes/index.tsx` | Redirects `/` to login, section selection, or dashboard. | Do not add an approval redirect here. |
| `frontend/vite.config.ts` | Proxies frontend API paths during local development. | Point the proxy to the Node.js server’s port. |
| `frontend/src/routeTree.gen.ts` | Generated TanStack Router declarations. | Regenerate this file after adding a future `/auth/callback` route. Do not normally edit it by hand. |

## 4. Current frontend folder map

The important folders currently look like this:

```text
AVC_choir/
├── README.md
└── frontend/
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── components/
        │   ├── auth/
        │   │   └── GoogleAuthButton.tsx
        │   ├── dashboard/
        │   │   └── MemberDashboard.tsx
        │   ├── layout/
        │   │   └── AppSidebar.tsx
        │   └── ui/
        ├── lib/
        │   ├── api/
        │   │   ├── client.ts
        │   │   └── services/
        │   │       ├── auth.ts
        │   │       └── members.ts
        │   └── auth/
        │       └── context.tsx
        ├── routes/
        │   ├── login.tsx
        │   ├── register.tsx
        │   ├── select-section.tsx
        │   ├── _app.tsx
        │   ├── _app.dashboard.tsx
        │   └── index.tsx
        └── routeTree.gen.ts
```

The approval-specific files were intentionally removed: `frontend/src/routes/pending.tsx` and `frontend/src/routes/_app.approvals.tsx`. The approval methods were also removed from `frontend/src/lib/api/services/members.ts`.

## 5. Demo authentication: why any email and password works now

Open `frontend/src/lib/api/client.ts`. The file currently contains a local `demoUser` and a `request()` function. The important demo branch is conceptually this:

```ts
if (url.includes("/auth/login/") || url.includes("/auth/register/")) {
  // FRONTEND DEMO: this branch intentionally accepts any email and password.
  // BACKEND HANDOFF: replace this mock branch with a real Node.js request later.
  persistUser(demoUser);
  return { data: { user: demoUser, token: "mock-token" }, status: 200 } as response;
}
```

The demo user is intentionally configured as follows:

```ts
const demoUser = {
  id: "demo-user",
  full_name: "Alex Morgan",
  email: "demo@avc.local",
  phone: "+1 555 0100",
  role: "member",
  section: null,
};
```

Because the role is `member` and the section is initially `null`, both login and sign-up follow the desired sequence. The login or registration screen calls `useAuth().login()`, the app notices that no section has been chosen, and the user is routed to `/select-section`. After a section is chosen, `/dashboard` renders the existing `MemberDashboard` component.

When the Node.js backend is eventually connected, replace the mock branch but keep the same service method names and response shape. During that future work, real credentials must be validated by Node.js. The frontend must never be used as the place where password validation or Google client-secret validation happens.

## 6. Email/password login integration

### 6.1 React file: `frontend/src/routes/login.tsx`

The login route has three relevant parts.

First, it collects the two form fields:

```tsx
// BACKEND HANDOFF: keep these field names aligned with the Node.js request body.
<form onSubmit={handleSubmit}>
  <Input id="email" type="email" />
  <Input id="password" type="password" />
  <Button type="submit">Sign in</Button>
</form>
```

Second, `handleSubmit()` calls the service layer. This is the exact React-to-API boundary:

```tsx
// BACKEND HANDOFF: authService.login() is the React-to-Node.js boundary.
const response = await authService.login({ email, password });
const user = response.data.user;
login(user, response.data.token);
```

The future Node.js endpoint must be:

```text
POST /auth/login/
```

Request JSON:

```json
{
  "email": "person@example.com",
  "password": "their-password"
}
```

Recommended bearer-token response:

```json
{
  "token": "short-lived-session-token",
  "user": {
    "id": "user-id",
    "full_name": "Person Name",
    "email": "person@example.com",
    "phone": "+254700000000",
    "role": "member",
    "section": null,
    "date_joined": "2026-08-25T10:00:00.000Z"
  }
}
```

A cookie-based response may return only the user object and set a secure httpOnly cookie in the response headers. If that strategy is used, the API client must send `credentials: "include"` and `authService.login()` may receive an optional token rather than a required token.

Third, login decides which page to open:

```tsx
login(user, response.data.token);
if (user.section) {
  navigate({ to: "/dashboard" });
} else {
  navigate({ to: "/select-section" });
}
```

This is why a user who has no section does not go directly to the dashboard. The user chooses a section first. A user whose section is already stored goes directly to `/dashboard`.

## 7. Email/password sign-up integration

### 7.1 React file: `frontend/src/routes/register.tsx`

The registration form now uses clear placeholders:

```tsx
<Input placeholder="Enter your first name" />
<Input placeholder="Enter your last name" />
<Input placeholder="Enter your email" />
<Input placeholder="Enter your phone number" />
<Input placeholder="Enter your password" type="password" />
<Input placeholder="Confirm your password" type="password" />
```

The form does not contain a leadership access-code field. The future Node.js registration request should receive only the normal account data:

```json
{
  "first_name": "Person",
  "last_name": "Name",
  "email": "person@example.com",
  "phone": "+254700000000",
  "password": "their-password"
}
```

The connection point is `onSubmit()`:

```tsx
// BACKEND HANDOFF: authService.register() is the React-to-Node.js registration boundary.
const response = await authService.register({
  first_name: data.first_name,
  last_name: data.last_name,
  email: data.email,
  phone: data.phone,
  password: data.password,
});

// A real backend should return a session or set an httpOnly cookie here.
login(response.data.user, response.data.token);
navigate({ to: "/select-section" });
```

The future Node.js endpoint is:

```text
POST /auth/register/
```

A successful response should contain the created user and, when using bearer sessions, a token:

```json
{
  "token": "short-lived-session-token",
  "user": {
    "id": "user-id",
    "full_name": "Person Name",
    "email": "person@example.com",
    "phone": "+254700000000",
    "role": "member",
    "section": null,
    "date_joined": "2026-08-25T10:00:00.000Z"
  }
}
```

The current frontend sends the registration response directly into the auth context and then opens section selection. This creates the required long-term path: after real registration, the user chooses a section and then sees `MemberDashboard`.

## 8. Section selection integration

### 8.1 React file: `frontend/src/routes/select-section.tsx`

The user chooses one of four values: `soprano`, `alto`, `tenor`, or `bass`. The connection point is `handleContinue()`:

```tsx
// BACKEND HANDOFF: save this selection for the authenticated Node.js user.
await authService.setSection(selected);
updateUser({ section: selected });
navigate({ to: "/dashboard" });
```

The future endpoint is:

```text
POST /auth/section/
```

Request JSON:

```json
{
  "section": "alto"
}
```

The Node.js backend should identify the user from the current session rather than trusting a user ID sent from the browser. It should validate that the value is one of the four supported sections and return either a success response or a `401`/`403` error when the session is missing or expired.

The frontend updates its local auth user and navigates to `/dashboard` only after the service call succeeds. The dashboard route then sees `user.role === "member"` and renders `MemberDashboard`.

## 9. How the dashboard reaches MemberDashboard

### 9.1 React file: `frontend/src/routes/_app.dashboard.tsx`

This file is the dashboard switchboard. The relevant logic is:

```tsx
const { user } = useAuth();

// BACKEND HANDOFF: Node.js supplies user.role and user.section through login or /auth/me/.
// A normal member must keep role="member" so this renders the existing MemberDashboard.
switch (user.role) {
  case "president":
    return <PresidentDashboard />;
  case "secretary":
    return <SecretaryDashboard />;
  case "custodian":
    return <CustodianDashboard />;
  default:
    return <MemberDashboard />;
}
```

For a normal member account, Node.js must return:

```json
{
  "role": "member"
}
```

The actual component is:

```text
frontend/src/components/dashboard/MemberDashboard.tsx
```

That component already loads the member’s notifications, documents, debt, and attendance through separate service modules. It should not be changed to perform login or registration. Authentication belongs in `login.tsx`, `register.tsx`, `auth.ts`, `client.ts`, and `context.tsx`; dashboard data belongs in the dashboard service files.

### 9.2 React file: `frontend/src/components/dashboard/MemberDashboard.tsx`

The data boundary is the `useEffect()` call:

```tsx
// BACKEND HANDOFF: these service calls are the data boundary for the member dashboard.
Promise.all([
  notificationsService.list(),
  documentsService.listAll(),
  debtService.my(),
  attendanceService.my(),
]);
```

After Node.js is connected, these services should use the authenticated session automatically through the shared API client. Do not put the Node.js base URL, bearer-token logic, or Google OAuth code inside `MemberDashboard.tsx`.

## 10. Google sign-in and sign-up integration

### 10.1 React file: `frontend/src/components/auth/GoogleAuthButton.tsx`

This is a presentational component. It renders the Google logo, label, keyboard focus state, hover state, and `type="button"`. It intentionally does not contain a client secret, token exchange, password, or backend request.

```tsx
// BACKEND HANDOFF: keep this component presentational.
// The parent route owns the Google OAuth callback.
export function GoogleAuthButton({ label, onClick }) {
  return (
    <Button type="button" onClick={onClick}>
      <GoogleMark />
      <span>{label}</span>
    </Button>
  );
}
```

### 10.2 Sign-in button location

In `frontend/src/routes/login.tsx`, the button appears after the normal `Sign in` button:

```tsx
<form>{/* email/password controls and Sign in */}</form>
<div aria-hidden="true">or</div>

{/* BACKEND HANDOFF: connect this callback to Node.js Google OAuth. */}
<GoogleAuthButton
  label="Sign in with Google"
  onClick={() => {
    // Replace the toast with the OAuth start navigation later.
  }}
/>
```

### 10.3 Sign-up button location

In `frontend/src/routes/register.tsx`, the button appears after `Create Account`:

```tsx
<form>{/* registration controls and Create Account */}</form>
<div aria-hidden="true">or</div>

{/* BACKEND HANDOFF: connect this callback to Node.js Google OAuth. */}
<GoogleAuthButton
  label="Sign up with Google"
  onClick={() => {
    // Replace the toast with the OAuth start navigation later.
  }}
/>
```

### 10.4 Recommended Google OAuth flow for a beginner

Use the authorization-code flow. Keep the Google client secret on Node.js. Never put a Google client secret in React code or in a `VITE_*` environment variable because Vite variables are exposed to the browser bundle.

A simple future flow is:

1. The user clicks `Sign in with Google` or `Sign up with Google`.
2. React navigates the browser to a Node.js endpoint such as `/auth/google/start?intent=signin` or `/auth/google/start?intent=signup`.
3. Node.js creates a short-lived `state` value and redirects the browser to Google’s authorization page.
4. Google redirects back to a Node.js callback endpoint, not directly to a React page. The callback validates `state`, exchanges the authorization code, verifies the Google identity, and finds or creates the AVC account.
5. Node.js creates the AVC session. Prefer a secure httpOnly cookie for a beginner-friendly production setup. Do not put a reusable token in the browser URL.
6. Node.js redirects the browser to a future React route such as `/auth/callback`.
7. The React callback calls `GET /auth/me/`, hydrates the auth context, and navigates to `/select-section` when `user.section` is empty or `/dashboard` when a section already exists.

The `intent` query parameter is useful for UX and logging, but the backend must remain the authority for account creation and identity rules. A Google user who already has an account should be signed in rather than duplicated. A Google sign-up for a new person should create a normal `member` account with no approval gate, then follow section selection.

## 11. Recommended backend folder to create

No backend folder is created by this task. When the backend developer begins, create a sibling folder next to `frontend`:

```text
AVC_choir/
├── frontend/
└── backend/
    ├── package.json
    ├── .env
    └── src/
        ├── server.ts
        ├── app.ts
        ├── routes/
        │   ├── auth.routes.ts
        │   └── account.routes.ts
        ├── controllers/
        │   ├── auth.controller.ts
        │   └── account.controller.ts
        ├── services/
        │   └── google-oauth.service.ts
        ├── middleware/
        │   ├── auth.middleware.ts
        │   └── error.middleware.ts
        ├── db/
        │   ├── client.ts
        │   └── users.repository.ts
        └── types/
            └── auth.types.ts
```

This structure is a recommendation, not a frontend requirement. The important point is that route definitions, controllers, OAuth logic, session middleware, and database access stay in Node.js. React should call the API through the existing service layer.

### 11.1 Suggested beginner responsibilities

| Backend folder/file | Beginner-friendly responsibility |
| --- | --- |
| `backend/src/server.ts` | Start the Node.js HTTP server. |
| `backend/src/app.ts` | Create the Express app, register JSON parsing, CORS, cookies, routes, and error handling. |
| `backend/src/routes/auth.routes.ts` | Declare `/auth/register/`, `/auth/login/`, `/auth/me/`, `/auth/logout/`, `/auth/section/`, and Google OAuth routes. |
| `backend/src/controllers/auth.controller.ts` | Read request data, call services, and send HTTP responses. |
| `backend/src/services/google-oauth.service.ts` | Communicate with Google, exchange authorization codes, and verify identities. Keep client secrets here or in a dedicated server-only configuration module. |
| `backend/src/middleware/auth.middleware.ts` | Read the cookie or bearer token and attach the current user to the request. |
| `backend/src/db/users.repository.ts` | Create, find, and update user records. |
| `backend/.env` | Store server-only values such as database URLs, session secrets, and Google client secrets. |

## 12. Exact React-to-Node.js connection steps

### Step 1: Start a Node.js server

Create the backend folder and install the server dependencies selected by the backend developer, for example Express, a CORS package, a cookie parser, a password hashing package, a session or JWT package, and the project’s database driver. The backend developer should use the project’s chosen database and authentication libraries rather than adding those packages to React.

Start Node.js on port `4000` during development because the current Vite proxy points API namespaces to `http://127.0.0.1:4000`.

### Step 2: Register the auth routes

The Node.js server should expose these routes:

| HTTP method | Route | Used by |
| --- | --- | --- |
| `POST` | `/auth/register/` | `authService.register()` in `register.tsx` |
| `POST` | `/auth/login/` | `authService.login()` in `login.tsx` |
| `GET` | `/auth/me/` | `authService.me()` in `_app.tsx` |
| `POST` | `/auth/logout/` | `authService.logout()` and future logout wiring |
| `POST` | `/auth/section/` | `authService.setSection()` in `select-section.tsx` |
| `PATCH` | `/accounts/profile/` | `authService.updateProfile()` |
| `GET` | `/auth/google/start` | Future callbacks in login and register |
| `GET` | `/auth/google/callback` | Node.js-only Google callback |

The frontend service methods already use trailing slashes. Keep the route spelling consistent or update `frontend/src/lib/api/services/auth.ts` in one deliberate change.

### Step 3: Configure the frontend proxy

Open `frontend/vite.config.ts`. The current proxy contains entries like:

```ts
// BACKEND HANDOFF: point these namespaces at the Node.js API during local development.
proxy: {
  "/auth": { target: "http://127.0.0.1:4000", changeOrigin: true },
  "/accounts": { target: "http://127.0.0.1:4000", changeOrigin: true },
}
```

If Node.js runs on another port, change the target there. Do not add a second hard-coded URL inside individual React components. For production, configure the deployed frontend and backend origins through environment variables or the hosting platform’s reverse proxy.

### Step 4: Replace the mock API client

Open `frontend/src/lib/api/client.ts`. Keep the public `api.get`, `api.post`, `api.put`, `api.patch`, and `api.delete` methods stable. Replace the internal mock `request()` implementation with a real `fetch` or Axios implementation.

A real request function must:

- Prefix relative service paths with the configured Node.js API origin when needed.
- Send JSON request bodies with `Content-Type: application/json`.
- Use `credentials: "include"` when the backend uses httpOnly cookies.
- Or send `Authorization: Bearer <token>` when the backend uses bearer tokens.
- Parse JSON responses.
- Convert non-2xx responses into errors with a stable `message` or `detail` field.
- Treat `401` and `403` consistently so the auth context can clear the session.
- Remove the local `demoUser` branch after the backend is ready.

### Step 5: Keep auth types in one place

Open `frontend/src/lib/api/services/auth.ts`. This file is the single frontend contract for auth request payloads and response types.

The registration payload is:

```ts
interface RegisterPayload {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  password: string;
}
```

The user response contains:

```ts
interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: "member" | "president" | "secretary" | "custodian";
  section?: "bass" | "tenor" | "alto" | "soprano" | null;
  date_joined: string;
  avatar?: string | null;
}
```

There is intentionally no `approved`, `is_approved`, or `leadership_code` field in the current frontend auth contract.

### Step 6: Hydrate the React auth context

Open `frontend/src/lib/auth/context.tsx`. It stores the user under `avc_user` and, in bearer-token mode, the token under `avc_token`.

```tsx
// BACKEND HANDOFF: normalize the Node.js session response into AuthUser.
const login = (user: AuthUser, token?: string) => {
  if (token) window.localStorage.setItem("avc_token", token);
  setUser(user);
};
```

For httpOnly-cookie sessions, the backend sets the cookie and React should rely on `authService.me()` to hydrate the user. For bearer tokens, the API client can read `avc_token` and attach it to protected requests. Choose one production strategy and document it; do not silently mix both.

### Step 7: Refresh the session in the protected layout

Open `frontend/src/routes/_app.tsx`. On mount, the layout calls `authService.me()` to refresh the authenticated user. A missing or expired session should clear local state and navigate to `/login`.

There must be no approval check in this layout. The only onboarding check currently needed is whether `user.section` is missing. If it is missing, navigate to `/select-section`; otherwise let the user continue to the dashboard.

### Step 8: Add a future callback route for Google

When the backend is ready, create:

```text
frontend/src/routes/auth.callback.tsx
```

The page should:

1. Render a loading state.
2. Ask the API client for the current session with `authService.me()` or exchange a one-time code.
3. Call `useAuth().login()` if a bearer token is returned.
4. Navigate to `/select-section` when there is no `user.section`.
5. Navigate to `/dashboard` when a section already exists.
6. Show a clear error and a link to `/login` when Google authentication fails.

After creating the route, regenerate `frontend/src/routeTree.gen.ts` using the project’s TanStack Router generation workflow. The generated file should not be edited manually during normal work.

## 13. Suggested Express route/controller outline for the backend developer

The following is a guide for the future Node.js developer. It is not implemented in this repository.

```ts
// backend/src/routes/auth.routes.ts
router.post("/register/", authController.register);
router.post("/login/", authController.login);
router.get("/me/", requireSession, authController.me);
router.post("/logout/", requireSession, authController.logout);
router.post("/section/", requireSession, authController.setSection);
router.get("/google/start", authController.googleStart);
router.get("/google/callback", authController.googleCallback);
```

```ts
// backend/src/controllers/auth.controller.ts
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    // Validate input, find the user, compare the password, and create a session.
    // Return { token, user } for bearer mode, or set an httpOnly cookie for cookie mode.
    res.json({ token, user });
  } catch (error) {
    next(error);
  }
}
```

The backend developer should add validation, password hashing, rate limiting, secure cookies, CSRF protection where appropriate, and consistent error responses before production use. The React code should remain responsible for rendering the form, calling the service, showing errors, and navigating after a successful response.

## 14. Environment variables

### Frontend-safe variables

Only values safe to expose in a browser bundle belong in Vite variables:

```bash
# frontend/.env.local
VITE_API_BASE_URL=http://localhost:4000
VITE_APP_URL=http://localhost:5173
```

### Backend-only variables

Secrets belong only in the Node.js backend environment:

```bash
# backend/.env
PORT=4000
FRONTEND_URL=http://localhost:5173
SESSION_SECRET=replace-with-a-long-random-value
GOOGLE_CLIENT_ID=replace-with-google-client-id
GOOGLE_CLIENT_SECRET=replace-with-server-only-secret
GOOGLE_CALLBACK_URL=http://localhost:4000/auth/google/callback
DATABASE_URL=replace-with-database-connection
```

Never prefix a secret with `VITE_`. Vite exposes `VITE_*` values to the client application.

## 15. Error behavior the frontend expects

The Node.js API should use correct HTTP status codes and return readable JSON. A beginner-friendly error response is:

```json
{
  "message": "Invalid email or password"
}
```

Use `400` for invalid input, `401` for missing or invalid credentials, `403` for a valid session that is not allowed to perform an action, `404` for a missing resource, and `409` for a duplicate email when that convention is adopted by the project. The frontend API client should preserve the message so `toast.error()` can show it.

For Google OAuth, handle denial, cancelled login, invalid `state`, duplicate identity, and expired sessions. The callback route should never leave the user on a blank screen.

## 16. No-approval rule

The current product decision is that registration does not wait for an administrator. Do not add any of the following back into the auth flow:

- An `approved` or `is_approved` requirement before entering the app.
- A `/pending` redirect.
- A leadership access-code field in the public sign-up form.
- An approvals page in the sidebar.
- An “Awaiting approval” status on `MemberDashboard`.

If an approval workflow is required later, it must be discussed as a separate feature and given a new API contract. It must not be reintroduced accidentally while implementing normal authentication.

## 17. Beginner testing checklist

Run the frontend and the future backend separately during development:

```bash
# Terminal 1
cd backend
npm run dev

# Terminal 2
cd frontend
npm run dev
```

Then test the following manually:

| Test | Expected result |
| --- | --- |
| Open `/` while logged out | React opens `/login`. |
| Enter any email and password in current demo mode | Login succeeds. |
| After demo login with no section | React opens `/select-section`. |
| Choose `alto` and click Continue | React opens `/dashboard`. |
| Dashboard role is `member` | Existing `MemberDashboard` is visible. |
| Submit registration in demo mode | The user is logged in locally, then sent to section selection. |
| Enter first and last names | Placeholders read `Enter your first name` and `Enter your last name`. |
| Click Google buttons now | An informational toast appears; no backend request is made. |
| Click Google buttons after integration | Browser starts the Node.js OAuth flow. |
| Refresh the dashboard after real integration | `/auth/me/` restores the session. |
| Log out | The server session is invalidated and the user returns to `/login`. |

## 18. Frontend validation commands

From `frontend/`, run:

```bash
npx tsc --noEmit
npm run lint
npm run build:spa
```

The repository may contain unrelated TypeScript errors in older dashboard or role-navigation files. When that happens, identify whether an error is inside the authentication files listed in this README or in an unrelated existing feature before changing scope.

## 19. Summary for the backend developer

The backend developer should begin at `frontend/src/lib/api/services/auth.ts` to understand the request and response contracts, then replace the mock transport in `frontend/src/lib/api/client.ts`. Next, implement the Node.js routes for registration, login, session hydration, logout, and section selection. After that, connect the two Google button callbacks in `login.tsx` and `register.tsx` to the Node.js OAuth start route and create a future `auth.callback.tsx` route for the browser return path.

The successful user journey must remain:

```text
Email/password login or registration
        ↓
Authenticated user session
        ↓
Choose section when section is empty
        ↓
/dashboard
        ↓
frontend/src/components/dashboard/MemberDashboard.tsx
```

No real backend is connected by the current task. The comments and this README are the handoff instructions for the developer who will connect React and Node.js later.

## References

[1]: https://react.dev/learn "React documentation"
[2]: https://nodejs.org/en/learn/getting-started/introduction-to-nodejs "Node.js introduction"
[3]: https://expressjs.com/en/starter/basic-routing.html "Express basic routing"
[4]: https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS "MDN: Cross-Origin Resource Sharing"
[5]: https://datatracker.ietf.org/doc/html/rfc6749 "OAuth 2.0 Authorization Framework"
[6]: https://datatracker.ietf.org/doc/html/rfc7636 "Proof Key for Code Exchange by OAuth Public Clients"
[7]: https://developer.mozilla.org/en-US/docs/Web/HTTP/Cookies "MDN: HTTP cookies"
