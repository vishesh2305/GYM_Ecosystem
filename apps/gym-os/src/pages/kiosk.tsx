import { ApiError, createClient, routes } from "@gym/contracts";
import { CircleCheck, CircleX, QrCode } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { messageOf } from "@/lib/api";
import { doorText, freshScan, isPassCode } from "@/lib/kiosk";

/**
 * The entrance tablet (ADR 013). It holds no staff session: the Worker keeps the tablet's own token in a
 * cookie and sends it on /v1/kiosk calls only. Members show the QR code of their gym pass to the camera,
 * or a USB/Bluetooth scanner types it into the code field.
 */
const door = createClient({ baseUrl: "/api", fetch: (input, init) => fetch(input, init) });
const getKiosk = () => door(routes.getKiosk);
const checkIn = (code: string) => door(routes.kioskCheckIn, { body: { code } });
type Kiosk = Awaited<ReturnType<typeof getKiosk>>;
type Result = { ok: boolean; title: string; detail?: string };

const textOf = (e: unknown) =>
  e instanceof Error && !(e instanceof ApiError) ? e.message : messageOf(e);

/** The tablet's device, or null when it is not paired (or was removed in Settings). */
async function loadKiosk(): Promise<Kiosk | null> {
  // A pairing link from Settings: /kiosk#pair=<token>. The token leaves the address bar at once.
  const token = new URLSearchParams(location.hash.slice(1)).get("pair");
  if (token) {
    history.replaceState(null, "", location.pathname);
    await pair(token);
  }
  try {
    return await getKiosk();
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 404)) return null;
    throw error;
  }
}

async function pair(token: string) {
  const res = await fetch("/api/kiosk/pair", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: token.trim() }),
  });
  if (!res.ok)
    throw new Error("This tablet code was not accepted. Add the tablet again in Settings.");
}

export function KioskPage() {
  const [kiosk, setKiosk] = useState<Kiosk | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const reload = () =>
    void loadKiosk().then(
      (k) => {
        setError(null);
        setKiosk(k);
      },
      (e: unknown) => setError(textOf(e)),
    );
  useEffect(() => {
    void loadKiosk().then(setKiosk, (e: unknown) => setError(textOf(e)));
  }, []);

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 text-center">
      {error ? (
        <>
          <p className="text-xl text-destructive">{error}</p>
          <Button size="lg" onClick={reload}>
            Try again
          </Button>
        </>
      ) : kiosk === undefined ? (
        <p className="text-muted-foreground">Starting…</p>
      ) : kiosk === null ? (
        <PairForm onPaired={reload} />
      ) : (
        <Door kiosk={kiosk} onUnpaired={() => setKiosk(null)} />
      )}
    </main>
  );
}

function PairForm({ onPaired }: { onPaired: () => void }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void pair(token).then(onPaired, (err: unknown) => setError(textOf(err)));
  };
  return (
    <form onSubmit={submit} className="grid w-full max-w-md gap-4">
      <h1 className="text-2xl font-semibold">Set up this tablet</h1>
      <p className="text-muted-foreground">
        In Gym OS on another device, open Settings, Entrance tablets, Add tablet. Scan the QR code
        it shows with this tablet&apos;s camera, or paste the tablet code here.
      </p>
      <Input
        aria-label="Tablet code"
        placeholder="kio.…"
        required
        value={token}
        onChange={(e) => setToken(e.target.value)}
      />
      {error && <p className="text-destructive">{error}</p>}
      <Button type="submit" size="lg">
        Set up
      </Button>
    </form>
  );
}

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

/** Read QR codes from the front camera where the browser can (Chrome on Android, ChromeOS, macOS). */
function useCamera(video: RefObject<HTMLVideoElement | null>, onCode: (code: string) => void) {
  const latest = useRef(onCode);
  useEffect(() => {
    latest.current = onCode;
  });
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    // shortcut: no camera reading where BarcodeDetector is missing (iPad, Firefox); a scanner or typing still works.
    const Barcode = (window as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    const element = video.current;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!Barcode || !element || !navigator.mediaDevices) {
      void Promise.resolve().then(() => !stopped && setAvailable(false));
      return () => {
        stopped = true;
      };
    }
    const detector = new Barcode({ formats: ["qr_code"] });
    const look = async () => {
      if (stopped) return;
      try {
        const [hit] = await detector.detect(element);
        if (hit) latest.current(hit.rawValue);
      } catch {
        // A frame that could not be read; try the next one.
      }
      timer = setTimeout(() => void look(), 250);
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user" }, audio: false })
      .then(async (s) => {
        stream = s;
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        element.srcObject = s;
        await element.play();
        setAvailable(true);
        void look();
      })
      .catch(() => !stopped && setAvailable(false));
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [video]);
  return available;
}

/** Keep the screen on while the door screen is open, where the browser allows it. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    const request = () =>
      void navigator.wakeLock
        ?.request("screen")
        .then((l) => (lock = l))
        .catch(() => undefined);
    const onVisible = () => {
      if (document.visibilityState === "visible") request();
    };
    request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release();
    };
  }, []);
}

const RESULT_MS = 4000;

function Door({ kiosk, onUnpaired }: { kiosk: Kiosk; onUnpaired: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const last = useRef<{ code: string; at: number } | null>(null);
  const busy = useRef(false);
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  useWakeLock();

  const show = (r: Result) => {
    setResult(r);
    setTimeout(() => {
      setResult(null);
      busy.current = false;
      field.current?.focus();
    }, RESULT_MS);
  };

  const submit = (raw: string) => {
    const code = raw.trim();
    const now = Date.now();
    if (!code || busy.current || !freshScan(code, last.current, now)) return;
    last.current = { code, at: now };
    busy.current = true;
    if (!isPassCode(code)) return show({ ok: false, title: "That is not a gym pass" });
    checkIn(code).then(
      (answer) =>
        show(
          answer.allowed
            ? { ok: true, title: `Welcome, ${answer.member?.name ?? "come in"}!` }
            : { ok: false, title: "Sorry, you cannot come in", detail: doorText(answer.reason) },
        ),
      (error: unknown) => {
        // Removed in Settings: back to the set-up screen.
        if (error instanceof ApiError && error.status === 401) return onUnpaired();
        show({
          ok: false,
          title: "Cannot check you in right now",
          detail: "Please see the front desk.",
        });
      },
    );
  };
  const camera = useCamera(video, submit);

  return (
    <div className="grid w-full max-w-2xl gap-6">
      <p className="text-sm text-muted-foreground">{kiosk.name}</p>
      {result ? (
        <div
          role="status"
          className={`grid justify-items-center gap-4 rounded-xl p-10 text-white ${
            result.ok ? "bg-green-600" : "bg-destructive"
          }`}
        >
          {result.ok ? <CircleCheck className="size-24" /> : <CircleX className="size-24" />}
          <p className="text-4xl font-semibold">{result.title}</p>
          {result.detail && <p className="text-2xl">{result.detail}</p>}
        </div>
      ) : (
        <div className="grid justify-items-center gap-4">
          <h1 className="text-4xl font-semibold">Scan your gym pass</h1>
          <p className="text-xl text-muted-foreground">
            {camera
              ? "Hold the QR code in your app up to the camera."
              : "Show the QR code in your app to the scanner."}
          </p>
        </div>
      )}
      <video
        ref={video}
        muted
        playsInline
        aria-label="Camera"
        className={
          camera
            ? "mx-auto aspect-video w-full max-w-md rounded-xl bg-black object-cover"
            : "hidden"
        }
      />
      {camera === false && <QrCode className="mx-auto size-24 text-muted-foreground" />}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(typed);
          setTyped("");
        }}
      >
        {/* Scanners that type like a keyboard end with Enter; the field keeps the focus for them. */}
        <Input
          ref={field}
          autoFocus
          aria-label="Pass code"
          placeholder="Or type the pass code"
          className="mx-auto max-w-md text-center"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => setTimeout(() => field.current?.focus(), 100)}
        />
      </form>
    </div>
  );
}
