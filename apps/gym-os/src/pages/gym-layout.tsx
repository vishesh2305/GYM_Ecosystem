import { useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  ChartColumn,
  CircleUser,
  ClipboardList,
  LayoutDashboard,
  Megaphone,
  Settings,
  UserCog,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useReducer } from "react";
import { Link, NavLink, Outlet, useOutletContext, useParams } from "react-router";
import { useAuth } from "@/app/auth";
import { CenteredPage, FullPageLoading } from "@/app/full-page";
import { ErrorAlert } from "@/components/error-alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api, messageOf, routes } from "@/lib/api";
import { roleLabel, type StaffRole } from "@/lib/roles";
import { cn } from "@/lib/utils";

const ALL = "all";

const getOrg = (orgId: string) => api(routes.getOrganisation, { params: { orgId } });
const getBranches = (orgId: string) => api(routes.listBranches, { params: { orgId } });

export type Gym = {
  org: Awaited<ReturnType<typeof getOrg>>;
  branches: Awaited<ReturnType<typeof getBranches>>;
  /** The branch picked in the header, or null for all the branches this person can see. */
  branchId: string | null;
};

/** Pages inside a gym read the gym, its branches and the picked branch from here. */
export const useGym = () => useOutletContext<Gym>();

const DESK: StaffRole[] = ["owner", "manager", "front_desk"];

/** The menu. Each later slice adds its pages here, with the roles that may open them. */
const NAV: { to: string; label: string; icon: LucideIcon; roles?: StaffRole[] }[] = [
  { to: "", label: "Dashboard", icon: LayoutDashboard },
  { to: "desk", label: "Front desk", icon: UserCheck, roles: DESK },
  { to: "members", label: "Members", icon: Users, roles: DESK },
  { to: "leads", label: "Leads", icon: Megaphone, roles: DESK },
  { to: "classes", label: "Classes", icon: CalendarDays },
  { to: "plans", label: "Plans", icon: ClipboardList, roles: DESK },
  { to: "reports", label: "Reports", icon: ChartColumn, roles: ["owner", "manager"] },
  { to: "staff", label: "Staff", icon: UserCog, roles: ["owner", "manager"] },
  { to: "settings", label: "Settings", icon: Settings, roles: ["owner", "manager"] },
];

export function GymLayout() {
  const { orgId = "" } = useParams();
  const org = useQuery({ queryKey: ["org", orgId], queryFn: () => getOrg(orgId) });
  const branches = useQuery({ queryKey: ["branches", orgId], queryFn: () => getBranches(orgId) });
  const [branchId, setBranchId] = useStoredBranch(orgId);

  if (org.isPending || branches.isPending) return <FullPageLoading />;
  if (org.isError || branches.isError)
    return (
      <CenteredPage>
        <div className="grid gap-4">
          <ErrorAlert message={messageOf(org.error ?? branches.error)} />
          <Button variant="outline" asChild>
            <Link to="/?pick">Back to your gyms</Link>
          </Button>
        </div>
      </CenteredPage>
    );

  // A stored branch this person can no longer see (closed, or access changed) falls back to all.
  const picked = branches.data.some((b) => b.id === branchId) ? branchId : null;
  const items = NAV.filter((item) => !item.roles || item.roles.includes(org.data.myRole));

  return (
    <div className="min-h-svh bg-muted/40">
      <header className="sticky top-0 z-10 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <span className="truncate font-semibold">{org.data.name}</span>
          <Badge variant="secondary" className="hidden sm:inline-flex">
            {roleLabel[org.data.myRole]}
          </Badge>
          <div className="ml-auto flex items-center gap-2">
            {branches.data.length > 1 ? (
              <Select
                value={picked ?? ALL}
                onValueChange={(v) => setBranchId(v === ALL ? null : v)}
              >
                <SelectTrigger className="w-40" aria-label="Branch">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All branches</SelectItem>
                  {branches.data.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="hidden text-sm text-muted-foreground sm:inline">
                {branches.data[0]?.name}
              </span>
            )}
            <UserMenu />
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4" aria-label="Main">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={label}
              to={to}
              end={to === ""}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2 border-b-2 px-3 py-2 text-sm whitespace-nowrap",
                  isActive
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )
              }
            >
              <Icon className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl p-4">
        <Outlet
          context={{ org: org.data, branches: branches.data, branchId: picked } satisfies Gym}
        />
      </main>
    </div>
  );
}

function UserMenu() {
  const { signOut } = useAuth();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Account">
          <CircleUser />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to="/?pick">Switch or add a gym</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>Sign out</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void signOut(true)}>
          Sign out on all devices
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The picked branch, remembered per gym on this device. Read on every render, so it follows the gym. */
function useStoredBranch(orgId: string) {
  const key = `gym-os:branch:${orgId}`;
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const set = (next: string | null) => {
    if (next) localStorage.setItem(key, next);
    else localStorage.removeItem(key);
    rerender();
  };
  return [localStorage.getItem(key), set] as const;
}
