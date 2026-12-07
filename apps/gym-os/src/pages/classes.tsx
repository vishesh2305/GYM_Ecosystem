import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Fragment, useState } from "react";
import { Link } from "react-router";
import { ErrorAlert } from "@/components/error-alert";
import { Field } from "@/components/field";
import { FormDialog } from "@/components/form-dialog";
import { EmptyRow, TableCard } from "@/components/table-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf, routes } from "@/lib/api";
import {
  WEEK_ORDER,
  WEEKDAY_NAMES,
  byDay,
  clockLabel,
  dayLabel,
  timeOf,
  weekRange,
  weekdaysLabel,
} from "@/lib/classes";
import { todayIn } from "@/lib/desk";
import { isManager } from "@/lib/roles";
import { useBusy } from "@/lib/use-busy";
import { useGym } from "./gym-layout";
import { memberPath, useDebounced } from "./members";

const listSessions = (orgId: string, query: { from: string; to: string; branchId?: string }) =>
  api(routes.listClassSessions, { params: { orgId }, query });
type Session = Awaited<ReturnType<typeof listSessions>>[number];
const listClasses = (orgId: string) => api(routes.listClasses, { params: { orgId }, query: {} });
type GymClass = Awaited<ReturnType<typeof listClasses>>[number];
const listBookings = (orgId: string, sessionId: string) =>
  api(routes.listSessionBookings, { params: { orgId, sessionId } });
type Booking = Awaited<ReturnType<typeof listBookings>>[number];

const NONE = "none";
const BOOKING_STATUS: Record<Booking["status"], string> = {
  confirmed: "Booked",
  waitlisted: "Waiting",
  cancelled: "Cancelled",
  late_cancelled: "Cancelled late",
  attended: "Came",
  no_show: "Didn't come",
};

/** Staff names by id, for owners and managers (other roles cannot list staff, so they see none). */
function useStaffNames() {
  const { org } = useGym();
  const staff = useQuery({
    queryKey: ["staff", org.id],
    queryFn: () => api(routes.listStaff, { params: { orgId: org.id } }),
    enabled: isManager(org.myRole),
  });
  const list = staff.data ?? [];
  return { list, name: (id: string | null) => list.find((s) => s.id === id)?.name ?? null };
}

export function ClassesPage() {
  const { org } = useGym();
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">Classes</h1>
      {isManager(org.myRole) ? (
        <Tabs defaultValue="week">
          <TabsList>
            <TabsTrigger value="week">Sessions</TabsTrigger>
            <TabsTrigger value="timetable">Timetable</TabsTrigger>
          </TabsList>
          <TabsContent value="week">
            <Week />
          </TabsContent>
          <TabsContent value="timetable">
            <Timetable />
          </TabsContent>
        </Tabs>
      ) : (
        <Week />
      )}
    </div>
  );
}

/** One week of sessions, day by day, with places taken. */
function Week() {
  const { org, branchId } = useGym();
  const [today] = useState(() => todayIn(org.timezone));
  const [weeks, setWeeks] = useState(0);
  const range = weekRange(today, weeks, org.timezone);
  const sessions = useQuery({
    queryKey: ["sessions", org.id, branchId, range.from],
    queryFn: () =>
      listSessions(org.id, {
        from: range.from,
        to: range.to,
        ...(branchId && { branchId }),
      }),
  });
  const staff = useStaffNames();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = sessions.data?.find((s) => s.id === openId);

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">
          {dayLabel(range.first)} – {dayLabel(range.last)}
        </h2>
        <Button variant="outline" size="sm" onClick={() => setWeeks(weeks - 1)}>
          <ChevronLeft /> Previous week
        </Button>
        {weeks !== 0 && (
          <Button variant="outline" size="sm" onClick={() => setWeeks(0)}>
            This week
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => setWeeks(weeks + 1)}>
          Next week <ChevronRight />
        </Button>
      </div>
      {sessions.isError ? (
        <ErrorAlert message={messageOf(sessions.error)} />
      ) : (
        <TableCard>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Time</TableHead>
              <TableHead>Class</TableHead>
              <TableHead className="hidden md:table-cell">Room</TableHead>
              <TableHead className="hidden md:table-cell">Instructor</TableHead>
              <TableHead className="pr-4 text-right">Places</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!sessions.data ? (
              <EmptyRow columns={5}>Loading…</EmptyRow>
            ) : sessions.data.length === 0 ? (
              <EmptyRow columns={5}>No sessions this week.</EmptyRow>
            ) : (
              byDay(sessions.data, org.timezone).map((day) => (
                <Fragment key={day.date}>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableCell colSpan={5} className="pl-4 font-medium">
                      {dayLabel(day.date)}
                    </TableCell>
                  </TableRow>
                  {day.sessions.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="pl-4 tabular-nums">
                        {timeOf(s.startsAt, org.timezone)}–{timeOf(s.endsAt, org.timezone)}
                      </TableCell>
                      <TableCell>
                        <button
                          type="button"
                          className="font-medium hover:underline"
                          onClick={() => setOpenId(s.id)}
                        >
                          {s.name}
                        </button>{" "}
                        {s.status === "cancelled" && <Badge variant="destructive">Cancelled</Badge>}
                        {s.kind === "pt" && <Badge variant="secondary">Personal training</Badge>}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{s.room}</TableCell>
                      <TableCell className="hidden md:table-cell">
                        {staff.name(s.instructorId)}
                      </TableCell>
                      <TableCell className="pr-4 text-right tabular-nums">
                        {s.booked}/{s.capacity}
                        {s.waitlisted > 0 && ` (+${s.waitlisted} waiting)`}
                      </TableCell>
                    </TableRow>
                  ))}
                </Fragment>
              ))
            )}
          </TableBody>
        </TableCard>
      )}
      {open && <SessionDialog session={open} onClose={() => setOpenId(null)} />}
    </section>
  );
}

/** Who is booked; marking who came; booking members in; cancelling the session. */
function SessionDialog({ session, onClose }: { session: Session; onClose: () => void }) {
  const { org } = useGym();
  const queryClient = useQueryClient();
  const bookings = useQuery({
    queryKey: ["bookings", org.id, session.id],
    queryFn: () => listBookings(org.id, session.id),
  });
  const { busy, error, run } = useBusy();
  const [now] = useState(() => Date.now());
  const started = Date.parse(session.startsAt) <= now;
  const ended = Date.parse(session.endsAt) <= now;
  const open = session.status === "scheduled";
  const desk = org.myRole !== "trainer";
  const act = (work: () => Promise<unknown>) =>
    void run(async () => {
      await work();
      await queryClient.invalidateQueries({ queryKey: ["bookings", org.id, session.id] });
      await queryClient.invalidateQueries({ queryKey: ["sessions", org.id] });
    });
  const params = (bookingId: string) => ({ params: { orgId: org.id, bookingId } });
  const shown = bookings.data?.filter(
    (b) => b.status !== "cancelled" && b.status !== "late_cancelled",
  );
  const day = todayIn(org.timezone, new Date(session.startsAt));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{session.name}</DialogTitle>
          <DialogDescription>
            {dayLabel(day)}, {timeOf(session.startsAt, org.timezone)}–
            {timeOf(session.endsAt, org.timezone)}
            {session.room && `, ${session.room}`}. {session.booked} of {session.capacity} places
            taken
            {session.waitlisted > 0 && `, ${session.waitlisted} waiting`}.
          </DialogDescription>
        </DialogHeader>
        {session.status === "cancelled" && (
          <ErrorAlert message={`Cancelled: ${session.cancelReason ?? "no reason given"}.`} />
        )}
        {(error || bookings.isError) && <ErrorAlert message={error ?? messageOf(bookings.error)} />}
        {!shown ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody has booked yet.</p>
        ) : (
          <ul className="grid gap-2">
            {shown.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2">
                <span className="mr-auto">
                  {desk ? (
                    <Link to={memberPath(org.id, b.memberId)} className="hover:underline">
                      {b.memberName}
                    </Link>
                  ) : (
                    b.memberName
                  )}{" "}
                  <Badge variant={b.status === "no_show" ? "destructive" : "secondary"}>
                    {BOOKING_STATUS[b.status]}
                    {b.waitlistPosition && ` #${b.waitlistPosition}`}
                  </Badge>
                </span>
                {started && b.status !== "waitlisted" && (
                  <>
                    <Button
                      size="sm"
                      variant={b.status === "attended" ? "default" : "outline"}
                      disabled={busy}
                      onClick={() =>
                        act(() =>
                          api(routes.markAttendance, { ...params(b.id), body: { attended: true } }),
                        )
                      }
                    >
                      Came
                    </Button>
                    <Button
                      size="sm"
                      variant={b.status === "no_show" ? "default" : "outline"}
                      disabled={busy}
                      onClick={() =>
                        act(() =>
                          api(routes.markAttendance, {
                            ...params(b.id),
                            body: { attended: false },
                          }),
                        )
                      }
                    >
                      Didn&apos;t come
                    </Button>
                  </>
                )}
                {desk && !started && open && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => act(() => api(routes.cancelBooking, params(b.id)))}
                  >
                    Cancel booking
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!started && open && (
          <p className="text-xs text-muted-foreground">
            You can mark who came once the session starts. Anyone not marked is settled from
            check-ins after it ends.
          </p>
        )}
        {desk && open && !ended && <BookMember sessionId={session.id} busy={busy} onBook={act} />}
        {isManager(org.myRole) && open && !ended && (
          <CancelSession sessionId={session.id} busy={busy} onCancel={act} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BookMember({
  sessionId,
  busy,
  onBook,
}: {
  sessionId: string;
  busy: boolean;
  onBook: (work: () => Promise<unknown>) => void;
}) {
  const { org } = useGym();
  const [text, setText] = useState("");
  const q = useDebounced(text.trim());
  const found = useQuery({
    queryKey: ["members", org.id, q, "pick"],
    queryFn: () => api(routes.listMembers, { params: { orgId: org.id }, query: { q, limit: 5 } }),
    enabled: q.length >= 2,
  });

  return (
    <div className="grid gap-2 border-t pt-4">
      <Label htmlFor="book-q">Book a member in</Label>
      <Input
        id="book-q"
        placeholder="Name or phone"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {q.length >= 2 && found.data && (
        <ul className="grid gap-1">
          {found.data.items.length === 0 && (
            <li className="text-sm text-muted-foreground">No member matches.</li>
          )}
          {found.data.items.map((m) => (
            <li key={m.id} className="flex items-center gap-2">
              <span className="mr-auto">
                {m.name} <span className="text-muted-foreground">{m.phone}</span>
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  onBook(async () => {
                    await api(routes.bookSession, {
                      params: { orgId: org.id, sessionId },
                      body: { memberId: m.id },
                    });
                    setText("");
                  })
                }
              >
                Book
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CancelSession({
  sessionId,
  busy,
  onCancel,
}: {
  sessionId: string;
  busy: boolean;
  onCancel: (work: () => Promise<unknown>) => void;
}) {
  const { org } = useGym();
  const [reason, setReason] = useState<string | null>(null);
  if (reason === null)
    return (
      <div className="border-t pt-4">
        <Button variant="outline" onClick={() => setReason("")}>
          Cancel this session
        </Button>
      </div>
    );
  return (
    <form
      className="grid gap-2 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        onCancel(() =>
          api(routes.cancelClassSession, {
            params: { orgId: org.id, sessionId },
            body: { reason },
          }),
        );
      }}
    >
      <Field id="cancel-reason" label="Why is it cancelled?" hint="Booked members are told.">
        <Input
          id="cancel-reason"
          required
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="destructive" disabled={busy}>
          Cancel session
        </Button>
        <Button type="button" variant="ghost" onClick={() => setReason(null)}>
          Keep it
        </Button>
      </div>
    </form>
  );
}

/** The weekly classes sessions are made from (owners and managers). */
function Timetable() {
  const { org, branches, branchId } = useGym();
  const queryClient = useQueryClient();
  const classes = useQuery({ queryKey: ["classes", org.id], queryFn: () => listClasses(org.id) });
  const staff = useStaffNames();
  // undefined: closed; null: a new class; a class: editing it.
  const [editing, setEditing] = useState<GymClass | null | undefined>(undefined);
  const { busy, error, run } = useBusy();
  const shown = classes.data?.filter((c) => !branchId || c.branchId === branchId);
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? "";
  const archive = (c: GymClass) => {
    if (!confirm(`Take ${c.name} off the timetable? Its upcoming sessions are cancelled.`)) return;
    void run(async () => {
      await api(routes.archiveClass, { params: { orgId: org.id, classId: c.id } });
      await queryClient.invalidateQueries({ queryKey: ["classes", org.id] });
      await queryClient.invalidateQueries({ queryKey: ["sessions", org.id] });
    });
  };

  return (
    <section className="grid gap-3">
      <div className="flex items-center gap-3">
        <p className="mr-auto text-sm text-muted-foreground">
          Weekly classes. Sessions for the next two weeks are made from these automatically.
        </p>
        <Button onClick={() => setEditing(null)}>
          <Plus /> New class
        </Button>
      </div>
      {(error || classes.isError) && <ErrorAlert message={error ?? messageOf(classes.error)} />}
      <TableCard>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Class</TableHead>
            <TableHead>Days</TableHead>
            <TableHead>Time</TableHead>
            <TableHead className="hidden md:table-cell">Instructor</TableHead>
            <TableHead className="text-right">Places</TableHead>
            <TableHead className="pr-4" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {!shown ? (
            <EmptyRow columns={6}>Loading…</EmptyRow>
          ) : shown.length === 0 ? (
            <EmptyRow columns={6}>No classes yet. Add one to start taking bookings.</EmptyRow>
          ) : (
            shown.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="pl-4">
                  <div className="font-medium">{c.name}</div>
                  <div className="text-sm text-muted-foreground">
                    {[branches.length > 1 && branchName(c.branchId), c.room]
                      .filter(Boolean)
                      .join(", ")}
                  </div>
                </TableCell>
                <TableCell>{weekdaysLabel(c.weekdays)}</TableCell>
                <TableCell className="tabular-nums">
                  {clockLabel(c.startTime)}, {c.durationMinutes} min
                </TableCell>
                <TableCell className="hidden md:table-cell">{staff.name(c.instructorId)}</TableCell>
                <TableCell className="text-right tabular-nums">{c.capacity}</TableCell>
                <TableCell className="pr-4 text-right whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(c)}>
                    Edit
                  </Button>
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => archive(c)}>
                    Archive
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </TableCard>
      {editing !== undefined && (
        <ClassDialog gymClass={editing} onClose={() => setEditing(undefined)} />
      )}
    </section>
  );
}

function ClassDialog({ gymClass, onClose }: { gymClass: GymClass | null; onClose: () => void }) {
  const { org, branches, branchId: picked } = useGym();
  const queryClient = useQueryClient();
  const staff = useStaffNames();
  const [branchId, setBranchId] = useState(picked ?? branches[0]?.id ?? "");
  const [name, setName] = useState(gymClass?.name ?? "");
  const [description, setDescription] = useState(gymClass?.description ?? "");
  const [room, setRoom] = useState(gymClass?.room ?? "");
  const [instructorId, setInstructorId] = useState(gymClass?.instructorId ?? NONE);
  const [capacity, setCapacity] = useState(String(gymClass?.capacity ?? 20));
  const [cancelHours, setCancelHours] = useState(
    String((gymClass?.cancelWindowMinutes ?? 120) / 60),
  );
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [startTime, setStartTime] = useState("07:00");
  const [duration, setDuration] = useState("60");
  const { busy, error, setError, run } = useBusy();

  const save = () => {
    const editable = {
      name,
      description: description.trim() || null,
      room: room.trim() || null,
      instructorId: instructorId === NONE ? null : instructorId,
      capacity: Number(capacity),
      cancelWindowMinutes: Math.round(Number(cancelHours) * 60),
    };
    if (!gymClass && weekdays.length === 0) return setError("Pick at least one day.");
    void run(async () => {
      if (gymClass)
        await api(routes.updateClass, {
          params: { orgId: org.id, classId: gymClass.id },
          body: editable,
        });
      else
        await api(routes.createClass, {
          params: { orgId: org.id, branchId },
          body: { ...editable, weekdays, startTime, durationMinutes: Number(duration) },
        });
      await queryClient.invalidateQueries({ queryKey: ["classes", org.id] });
      await queryClient.invalidateQueries({ queryKey: ["sessions", org.id] });
      onClose();
    });
  };
  const toggleDay = (day: number, on: boolean) =>
    setWeekdays(on ? [...weekdays, day] : weekdays.filter((d) => d !== day));
  const trainers = staff.list.filter((s) => s.status === "active");

  return (
    <FormDialog
      title={gymClass ? `Edit ${gymClass.name}` : "New class"}
      description={
        gymClass
          ? `${weekdaysLabel(gymClass.weekdays)} at ${clockLabel(gymClass.startTime)}. To change the days or time, archive this class and add a new one. Upcoming sessions change with it; bookings are kept.`
          : "A class that repeats every week. Members can book it from the member app."
      }
      submit={gymClass ? "Save" : "Add class"}
      busy={busy}
      error={error}
      onSubmit={save}
      onClose={onClose}
    >
      <Field id="c-name" label="Name">
        <Input
          id="c-name"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      {!gymClass && (
        <>
          {branches.length > 1 && (
            <Field id="c-branch" label="Branch">
              <Select value={branchId} onValueChange={setBranchId}>
                <SelectTrigger id="c-branch" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Days</legend>
            <div className="flex flex-wrap gap-3">
              {WEEK_ORDER.map((d) => (
                <div key={d} className="flex items-center gap-1.5">
                  <Checkbox
                    id={`day-${d}`}
                    checked={weekdays.includes(d)}
                    onCheckedChange={(v) => toggleDay(d, v === true)}
                  />
                  <Label htmlFor={`day-${d}`}>{WEEKDAY_NAMES[d]}</Label>
                </div>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <Field id="c-time" label="Starts at">
              <Input
                id="c-time"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </Field>
            <Field id="c-duration" label="Minutes">
              <Input
                id="c-duration"
                type="number"
                min={10}
                max={480}
                required
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </Field>
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field id="c-capacity" label="Places">
          <Input
            id="c-capacity"
            type="number"
            min={1}
            max={500}
            required
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
          />
        </Field>
        <Field id="c-room" label="Room">
          <Input
            id="c-room"
            maxLength={60}
            value={room}
            onChange={(e) => setRoom(e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {trainers.length > 0 && (
          <Field id="c-instructor" label="Instructor">
            <Select value={instructorId} onValueChange={setInstructorId}>
              <SelectTrigger id="c-instructor" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Nobody yet</SelectItem>
                {trainers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name ?? s.email ?? s.phone}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field
          id="c-window"
          label="Late cancel (hours)"
          hint="Cancelling this close to the start counts as late."
        >
          <Input
            id="c-window"
            type="number"
            min={0}
            max={48}
            step={0.5}
            required
            value={cancelHours}
            onChange={(e) => setCancelHours(e.target.value)}
          />
        </Field>
      </div>
      <Field id="c-about" label="About">
        <Textarea
          id="c-about"
          maxLength={500}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}
