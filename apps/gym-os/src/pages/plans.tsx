import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ErrorAlert } from "@/components/error-alert";
import { Field } from "@/components/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf, routes } from "@/lib/api";
import { paiseToRupees, parseRupees } from "@/lib/desk";
import { formatPaise } from "@/lib/format";
import { isManager } from "@/lib/roles";
import { useBusy } from "@/lib/use-busy";
import { useGym } from "./gym-layout";

const listPlans = (orgId: string, includeArchived: boolean) =>
  api(routes.listPlans, { params: { orgId }, query: { includeArchived: String(includeArchived) } });
export type Plan = Awaited<ReturnType<typeof listPlans>>[number];

export const plansQuery = (orgId: string, includeArchived = false) => ({
  queryKey: ["plans", orgId, includeArchived],
  queryFn: () => listPlans(orgId, includeArchived),
});

export const durationLabel = (plan: Pick<Plan, "durationUnit" | "durationCount">) =>
  `${plan.durationCount} ${plan.durationUnit}${plan.durationCount === 1 ? "" : "s"}`;

const GST_RATES = [0, 500, 1200, 1800, 2800] as const;
type GstRate = (typeof GST_RATES)[number];

export function PlansPage() {
  const { org } = useGym();
  const canEdit = isManager(org.myRole);
  const [showArchived, setShowArchived] = useState(false);
  const plans = useQuery(plansQuery(org.id, showArchived));
  // undefined: closed; null: a new plan; a plan: editing it.
  const [editing, setEditing] = useState<Plan | null | undefined>(undefined);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Plans</h1>
        <div className="flex items-center gap-2">
          <Checkbox
            id="archived"
            checked={showArchived}
            onCheckedChange={(v) => setShowArchived(v === true)}
          />
          <Label htmlFor="archived">Show archived</Label>
        </div>
        {canEdit && (
          <Button onClick={() => setEditing(null)}>
            <Plus /> New plan
          </Button>
        )}
      </div>

      {plans.isError ? (
        <ErrorAlert message={messageOf(plans.error)} />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Plan</TableHead>
                  <TableHead>Length</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead className="text-right">Member pays</TableHead>
                  <TableHead className="text-right">Freezes</TableHead>
                  <TableHead className="pr-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {plans.isPending ? (
                  <TableRow>
                    <TableCell colSpan={6} className="pl-4">
                      <Skeleton className="h-6 w-48" />
                    </TableCell>
                  </TableRow>
                ) : plans.data.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="pl-4 text-muted-foreground">
                      No plans yet.{canEdit && " Add one so members can join."}
                    </TableCell>
                  </TableRow>
                ) : (
                  plans.data.map((plan) => (
                    <TableRow key={plan.id}>
                      <TableCell className="pl-4 font-medium">
                        {plan.name} {plan.isTrial && <Badge variant="secondary">Trial</Badge>}{" "}
                        {!plan.active && <Badge variant="outline">Archived</Badge>}
                      </TableCell>
                      <TableCell>{durationLabel(plan)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatPaise(plan.pricePaise)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatPaise(plan.totalPaise)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {plan.maxFreezes === 0
                          ? "None"
                          : `${plan.maxFreezes} × up to ${plan.maxFreezeDays} days`}
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        {canEdit && (
                          <Button variant="ghost" size="sm" onClick={() => setEditing(plan)}>
                            Edit
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      <p className="text-sm text-muted-foreground">
        &quot;Member pays&quot; includes the joining fee and GST. Changing a plan does not change
        what members already signed up to.
      </p>

      {editing !== undefined && (
        <PlanDialog orgId={org.id} plan={editing} onClose={() => setEditing(undefined)} />
      )}
    </div>
  );
}

function PlanDialog({
  orgId,
  plan,
  onClose,
}: {
  orgId: string;
  plan: Plan | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(plan?.name ?? "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [durationCount, setDurationCount] = useState(String(plan?.durationCount ?? 1));
  const [durationUnit, setDurationUnit] = useState<"day" | "month">(plan?.durationUnit ?? "month");
  const [price, setPrice] = useState(plan ? paiseToRupees(plan.pricePaise) : "");
  const [joiningFee, setJoiningFee] = useState(plan ? paiseToRupees(plan.joiningFeePaise) : "0");
  const [gstRateBps, setGstRateBps] = useState<GstRate>(plan?.gstRateBps ?? 1800);
  const [isTrial, setIsTrial] = useState(plan?.isTrial ?? false);
  const [maxFreezes, setMaxFreezes] = useState(String(plan?.maxFreezes ?? 0));
  const [maxFreezeDays, setMaxFreezeDays] = useState(String(plan?.maxFreezeDays ?? 0));
  const [active, setActive] = useState(plan?.active ?? true);
  const { busy, error, setError, run } = useBusy();

  const save = (event: FormEvent) => {
    event.preventDefault();
    const pricePaise = parseRupees(price);
    const joiningFeePaise = parseRupees(joiningFee);
    if (pricePaise === null || joiningFeePaise === null) {
      setError("Enter the price and joining fee in rupees, for example 1500 or 1499.50.");
      return;
    }
    const common = {
      name,
      description,
      pricePaise,
      joiningFeePaise,
      gstRateBps,
      isTrial,
      maxFreezes: Number(maxFreezes),
      maxFreezeDays: Number(maxFreezeDays),
    };
    void run(async () => {
      if (plan)
        await api(routes.updatePlan, {
          params: { orgId, planId: plan.id },
          body: { ...common, active },
        });
      else
        await api(routes.createPlan, {
          params: { orgId },
          body: { ...common, durationUnit, durationCount: Number(durationCount) },
        });
      await queryClient.invalidateQueries({ queryKey: ["plans", orgId] });
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{plan ? "Edit plan" : "New plan"}</DialogTitle>
          <DialogDescription>
            Prices are before GST. GST is added to what members pay.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-4">
          <Field id="plan-name" label="Name">
            <Input id="plan-name" required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id="plan-description" label="Description (optional)">
            <Textarea
              id="plan-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          {!plan && (
            <div className="grid grid-cols-2 gap-3">
              <Field id="plan-length" label="Length">
                <Input
                  id="plan-length"
                  type="number"
                  min={1}
                  max={365}
                  required
                  value={durationCount}
                  onChange={(e) => setDurationCount(e.target.value)}
                />
              </Field>
              <Field id="plan-unit" label="In">
                <Select
                  value={durationUnit}
                  onValueChange={(v) => setDurationUnit(v === "day" ? "day" : "month")}
                >
                  <SelectTrigger id="plan-unit" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="month">Months</SelectItem>
                    <SelectItem value="day">Days</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field id="plan-price" label="Price (₹)">
              <Input
                id="plan-price"
                inputMode="decimal"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </Field>
            <Field id="plan-gst" label="GST">
              <Select
                value={String(gstRateBps)}
                onValueChange={(v) =>
                  setGstRateBps(GST_RATES.find((rate) => String(rate) === v) ?? 1800)
                }
              >
                <SelectTrigger id="plan-gst" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GST_RATES.map((rate) => (
                    <SelectItem key={rate} value={String(rate)}>
                      {rate / 100}%
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field
            id="plan-joining"
            label="Joining fee (₹)"
            hint="Charged once, on a member's first plan."
          >
            <Input
              id="plan-joining"
              inputMode="decimal"
              value={joiningFee}
              onChange={(e) => setJoiningFee(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="plan-freezes" label="Freezes allowed">
              <Input
                id="plan-freezes"
                type="number"
                min={0}
                max={12}
                value={maxFreezes}
                onChange={(e) => setMaxFreezes(e.target.value)}
              />
            </Field>
            <Field id="plan-freeze-days" label="Days per freeze, at most">
              <Input
                id="plan-freeze-days"
                type="number"
                min={0}
                max={180}
                value={maxFreezeDays}
                onChange={(e) => setMaxFreezeDays(e.target.value)}
              />
            </Field>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="plan-trial"
              checked={isTrial}
              onCheckedChange={(v) => setIsTrial(v === true)}
            />
            <Label htmlFor="plan-trial">Trial plan</Label>
          </div>
          {plan && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="plan-active"
                checked={active}
                onCheckedChange={(v) => setActive(v === true)}
              />
              <Label htmlFor="plan-active">Open for new members (untick to archive)</Label>
            </div>
          )}
          {error && <ErrorAlert message={error} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
