/** Staff roles, as in the API's `staffRole` (packages/contracts/src/routes/tenancy.ts). */
export type StaffRole = "owner" | "manager" | "front_desk" | "trainer";

export const roleLabel: Record<StaffRole, string> = {
  owner: "Owner",
  manager: "Manager",
  front_desk: "Front desk",
  trainer: "Trainer",
};

/** Owners and managers: business numbers, plans, cancelling (the API limits these to them too). */
export const isManager = (role: StaffRole) => role === "owner" || role === "manager";
