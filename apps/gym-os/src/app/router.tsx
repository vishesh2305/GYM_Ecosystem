import { createBrowserRouter } from "react-router";
import { RequireAuth } from "./auth";
import { DashboardPage } from "@/pages/dashboard";
import { DeskPage } from "@/pages/desk";
import { GymLayout } from "@/pages/gym-layout";
import { GymsPage } from "@/pages/gyms";
import { InvitePage } from "@/pages/invite";
import { MemberPage } from "@/pages/member";
import { MembersPage } from "@/pages/members";
import { NotFoundPage } from "@/pages/not-found";
import { PlansPage } from "@/pages/plans";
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
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "desk", element: <DeskPage /> },
      { path: "members", element: <MembersPage /> },
      { path: "members/:memberId", element: <MemberPage /> },
      { path: "plans", element: <PlansPage /> },
    ],
  },
  { path: "*", element: <NotFoundPage /> },
]);
