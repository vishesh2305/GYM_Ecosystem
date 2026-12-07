import { createBrowserRouter } from "react-router";
import { RequireAuth } from "./auth";
import { ClassesPage } from "@/pages/classes";
import { DashboardPage } from "@/pages/dashboard";
import { DeskPage } from "@/pages/desk";
import { GymLayout } from "@/pages/gym-layout";
import { GymsPage } from "@/pages/gyms";
import { InvitePage } from "@/pages/invite";
import { KioskPage } from "@/pages/kiosk";
import { LeadPage } from "@/pages/lead";
import { LeadsPage } from "@/pages/leads";
import { MemberPage } from "@/pages/member";
import { MembersPage } from "@/pages/members";
import { NotFoundPage } from "@/pages/not-found";
import { PayPage } from "@/pages/pay";
import { PlansPage } from "@/pages/plans";
import { ReportsPage } from "@/pages/reports";
import { SecurityPage } from "@/pages/security";
import { SettingsPage } from "@/pages/settings";
import { SignInPage } from "@/pages/sign-in";
import { StaffPage } from "@/pages/staff";

export const router = createBrowserRouter([
  { path: "/sign-in", element: <SignInPage /> },
  // The entrance tablet: no staff sign-in, its own device token (ADR 013).
  { path: "/kiosk", element: <KioskPage /> },
  { path: "/pay", element: <PayPage /> },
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
      { path: "classes", element: <ClassesPage /> },
      { path: "reports", element: <ReportsPage /> },
      { path: "leads", element: <LeadsPage /> },
      { path: "leads/:leadId", element: <LeadPage /> },
      { path: "staff", element: <StaffPage /> },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
  { path: "*", element: <NotFoundPage /> },
]);
