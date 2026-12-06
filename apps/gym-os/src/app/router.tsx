import { createBrowserRouter } from "react-router";
import { RequireAuth } from "./auth";
import { DashboardPage } from "@/pages/dashboard";
import { GymLayout } from "@/pages/gym-layout";
import { GymsPage } from "@/pages/gyms";
import { InvitePage } from "@/pages/invite";
import { NotFoundPage } from "@/pages/not-found";
import { SecurityPage } from "@/pages/security";
import { SignInPage } from "@/pages/sign-in";

export const router = createBrowserRouter([
  { path: "/sign-in", element: <SignInPage /> },
  {
    path: "/security",
    element: (
      <RequireAuth mfa={false}>
        <SecurityPage />
      </RequireAuth>
    ),
  },
  {
    // Links in staff invite emails: APP_URL/invite/<token> (apps/api/src/tenancy/staff.service.ts).
    path: "/invite/:token",
    element: (
      <RequireAuth mfa={false}>
        <InvitePage />
      </RequireAuth>
    ),
  },
  {
    path: "/",
    element: (
      <RequireAuth>
        <GymsPage />
      </RequireAuth>
    ),
  },
  {
    path: "/g/:orgId",
    element: (
      <RequireAuth>
        <GymLayout />
      </RequireAuth>
    ),
    children: [{ index: true, element: <DashboardPage /> }],
  },
  { path: "*", element: <NotFoundPage /> },
]);
