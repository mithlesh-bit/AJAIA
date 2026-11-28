"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import { api } from "@/lib/client";
import { Icon, type IconName } from "./Icon";
import { Avatar, LogoMark, Spinner } from "./ui";
import { buttonClass } from "./styles";

type Step = "email" | "code" | "name";

interface Props {
  next: string;
  initialStep?: Step;
  demoUsers: { email: string; name: string }[];
  demoCode: string;
}

export function AuthScreen({ next, initialStep = "email", demoUsers, demoCode }: Props) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(initialStep);
  const [email, setEmail] = useState("");
  const [isDemo, setIsDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  function finish() {
    router.replace(next);
    router.refresh();
  }

  async function requestCode(target = email) {
    setBusy("request");
    setError(null);
    try {
      const res = await api<{ demo: boolean; cooldown: number }>("/api/auth/otp/request", {
        method: "POST",
        body: JSON.stringify({ email: target }),
      });
      setIsDemo(res.demo);
      setCooldown(res.cooldown);
      setStep("code");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function verify(code: string, target = email) {
    setBusy("verify");
    setError(null);
    try {
      const res = await api<{ needsName: boolean }>("/api/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({ email: target, code }),
      });
      if (res.needsName) {
        setStep("name");
        setBusy(null);
      } else finish();
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
      return false;
    }
    return true;
  }

  async function demoSignIn(demoEmail: string) {
    setEmail(demoEmail);
    setBusy(demoEmail);
    setError(null);
    try {
      await api("/api/auth/otp/request", { method: "POST", body: JSON.stringify({ email: demoEmail }) });
      await api("/api/auth/otp/verify", { method: "POST", body: JSON.stringify({ email: demoEmail, code: demoCode }) });
      finish();
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="grid min-h-dvh flex-1 lg:grid-cols-[1.05fr_1fr]">
      <BrandPanel />

      <main className="flex flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center gap-2.5 lg:hidden">
          <LogoMark size={34} />
          <span className="text-lg font-bold tracking-tight">
            Ajaia <span className="font-serif italic text-brand">Docs</span>
          </span>
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <div key={step} className="animate-fade-up">
            {step === "email" && (
              <EmailStep email={email} setEmail={setEmail} busy={busy === "request"} onSubmit={() => requestCode()} />
            )}
            {step === "code" && (
              <CodeStep
                email={email}
                isDemo={isDemo}
                demoCode={demoCode}
                busy={busy === "verify"}
                resendBusy={busy === "request"}
                cooldown={cooldown}
                onVerify={verify}
                onResend={() => requestCode()}
                onBack={() => {
                  setStep("email");
                  setError(null);
                }}
              />
            )}
            {step === "name" && <NameStep onDone={finish} />}

            {error && (
              <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                <Icon name="alert" size={16} className="mt-0.5" />
                {error}
              </p>
            )}
          </div>

          {step === "email" && (
            <section className="mt-10 animate-fade-up" aria-labelledby="demo-title">
              <div className="mb-3 flex items-center gap-3">
                <span className="h-px flex-1 bg-line" />
                <h2 id="demo-title" className="text-xs font-semibold uppercase tracking-wider text-faint">
                  Reviewing? Use a demo account
                </h2>
                <span className="h-px flex-1 bg-line" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {demoUsers.map((u) => (
                  <button
                    key={u.email}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => demoSignIn(u.email)}
                    className="group flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface px-2 py-3.5 text-center transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-[var(--shadow-card)] disabled:opacity-60"
                  >
                    {busy === u.email ? (
                      <span className="flex h-9 w-9 items-center justify-center text-brand">
                        <Spinner />
                      </span>
                    ) : (
                      <Avatar user={u} size={36} />
                    )}
                    <span className="text-[13px] font-semibold leading-tight">{u.name.split(" ")[0]}</span>
                  </button>
                ))}
              </div>
              <p className="mt-3 text-center text-xs text-muted">
                One click, no inbox needed. Demo accounts use code <code className="font-mono font-semibold text-ink-2">{demoCode}</code>.
              </p>
            </section>
          )}
        </div>

        <p className="text-center text-xs text-faint">Passwordless sign-in · codes expire in 10 minutes</p>
      </main>
    </div>
  );
}

/* ---------------- Steps ---------------- */

function EmailStep({ email, setEmail, busy, onSubmit }: { email: string; setEmail: (v: string) => void; busy: boolean; onSubmit: () => void }) {
  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit();
  }
  return (
    <form onSubmit={submit} noValidate>
      <h1 className="font-serif text-[32px] font-semibold leading-tight tracking-tight">Welcome to Ajaia Docs</h1>
      <p className="mt-2 text-[15px] text-muted">
        Enter your email and we&apos;ll send you a 6-digit code. New here? Your account is created automatically.
      </p>
      <label className="mt-7 block">
        <span className="mb-1.5 block text-sm font-semibold">Email address</span>
        <span className="relative block">
          <Icon name="mail" size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 w-full rounded-xl border border-line-strong bg-surface pl-11 pr-3 text-[15px] outline-none transition placeholder:text-faint focus:border-brand focus:ring-4 focus:ring-brand/15"
          />
        </span>
      </label>
      <button type="submit" disabled={busy || !email.trim()} className={`${buttonClass("primary", "lg")} mt-4 w-full`}>
        {busy ? <Spinner /> : null}
        Continue with email
        {!busy && <Icon name="arrowRight" size={18} />}
      </button>
    </form>
  );
}

function CodeStep(props: {
  email: string;
  isDemo: boolean;
  demoCode: string;
  busy: boolean;
  resendBusy: boolean;
  cooldown: number;
  onVerify: (code: string) => Promise<boolean>;
  onResend: () => void;
  onBack: () => void;
}) {
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    inputs.current[0]?.focus();
  }, []);

  async function submit(code: string) {
    const ok = await props.onVerify(code);
    if (!ok) {
      setDigits(Array(6).fill(""));
      inputs.current[0]?.focus();
    }
  }

  function setAt(index: number, value: string) {
    const clean = value.replace(/\D/g, "");
    if (clean.length > 1) return fill(clean, index);
    const nextDigits = [...digits];
    nextDigits[index] = clean;
    setDigits(nextDigits);
    if (clean && index < 5) inputs.current[index + 1]?.focus();
    if (nextDigits.every(Boolean)) submit(nextDigits.join(""));
  }

  function fill(text: string, from = 0) {
    const chars = text.replace(/\D/g, "").slice(0, 6 - from).split("");
    const nextDigits = [...digits];
    chars.forEach((c, i) => (nextDigits[from + i] = c));
    setDigits(nextDigits);
    inputs.current[Math.min(from + chars.length, 5)]?.focus();
    if (nextDigits.every(Boolean)) submit(nextDigits.join(""));
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.key === "Backspace" && !digits[index] && index > 0) inputs.current[index - 1]?.focus();
    if (e.key === "ArrowLeft" && index > 0) inputs.current[index - 1]?.focus();
    if (e.key === "ArrowRight" && index < 5) inputs.current[index + 1]?.focus();
  }

  function onPaste(e: ClipboardEvent) {
    e.preventDefault();
    fill(e.clipboardData.getData("text"));
  }

  return (
    <div>
      <button onClick={props.onBack} className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <Icon name="arrowLeft" size={16} /> Use a different email
      </button>
      <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand">
        <Icon name="mail" size={22} />
      </span>
      <h1 className="font-serif text-[30px] font-semibold leading-tight tracking-tight">
        {props.isDemo ? "Enter the demo code" : "Check your inbox"}
      </h1>
      <p className="mt-2 text-[15px] text-muted">
        {props.isDemo ? "Demo accounts don't receive email. Signing in as " : "We sent a 6-digit code to "}
        <span className="font-semibold text-ink">{props.email}</span>.
      </p>
      {props.isDemo && (
        <p className="mt-3 rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm text-brand">
          Use code <code className="font-mono font-bold">{props.demoCode}</code>
        </p>
      )}

      <div className="mt-7 flex justify-between gap-2" onPaste={onPaste}>
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              inputs.current[i] = el;
            }}
            value={d}
            onChange={(e) => setAt(i, e.target.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            maxLength={6}
            disabled={props.busy}
            aria-label={`Digit ${i + 1}`}
            className="h-14 w-full min-w-0 rounded-xl border border-line-strong bg-surface text-center font-mono text-2xl font-bold outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15 disabled:opacity-60 sm:h-16"
          />
        ))}
      </div>

      <div className="mt-5 flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 text-muted">{props.busy && <Spinner className="text-brand" />}{props.busy ? "Verifying…" : "Code expires in 10 minutes"}</span>
        <button
          onClick={props.onResend}
          disabled={props.cooldown > 0 || props.resendBusy || props.isDemo}
          className="font-semibold text-brand hover:underline disabled:cursor-not-allowed disabled:text-faint disabled:no-underline"
        >
          {props.cooldown > 0 ? `Resend in ${props.cooldown}s` : "Resend code"}
        </button>
      </div>
    </div>
  );
}

function NameStep({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/me", { method: "PATCH", body: JSON.stringify({ name }) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
        <Icon name="check" size={24} strokeWidth={2.4} />
      </span>
      <h1 className="font-serif text-[30px] font-semibold leading-tight tracking-tight">You&apos;re in! One last thing</h1>
      <p className="mt-2 text-[15px] text-muted">What should we call you? Collaborators will see this name.</p>
      <label className="mt-7 block">
        <span className="mb-1.5 block text-sm font-semibold">Your name</span>
        <input
          autoFocus
          autoComplete="name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Priya Kapoor"
          className="h-12 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-[15px] outline-none transition placeholder:text-faint focus:border-brand focus:ring-4 focus:ring-brand/15"
        />
      </label>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={busy || !name.trim()} className={`${buttonClass("primary", "lg")} mt-4 w-full`}>
        {busy && <Spinner />} Get started
      </button>
    </form>
  );
}

/* ---------------- Brand panel (desktop) ---------------- */

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: "pencil", title: "Rich, calm writing", text: "Headings, lists, highlights and alignment. Autosaved as you type." },
  { icon: "upload", title: "Bring your files", text: "Turn .docx, .md or .txt files into editable docs in one drop." },
  { icon: "users", title: "Share your way", text: "Invite by email or share a link, as editor or viewer." },
];

function BrandPanel() {
  return (
    <aside className="relative hidden overflow-hidden bg-[#1a1532] text-white lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
      {/* soft gradient glows */}
      <div className="pointer-events-none absolute -left-32 -top-32 h-[520px] w-[520px] rounded-full bg-[#5B4FE9] opacity-50 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-40 right-[-120px] h-[480px] w-[480px] rounded-full bg-[#F26B5B] opacity-35 blur-[130px]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:22px_22px]" />

      <div className="relative flex items-center gap-2.5">
        <LogoMark size={36} />
        <span className="text-lg font-bold tracking-tight">
          Ajaia <span className="font-serif italic text-[#c9c2ff]">Docs</span>
        </span>
      </div>

      <div className="relative">
        <h2 className="font-serif text-5xl font-medium leading-[1.08] tracking-tight xl:text-[56px]">
          Write together,
          <br />
          <span className="italic text-[#c9c2ff]">beautifully.</span>
        </h2>
        <ul className="mt-10 space-y-5">
          {FEATURES.map((f) => (
            <li key={f.title} className="flex gap-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                <Icon name={f.icon} size={18} />
              </span>
              <span>
                <span className="block font-semibold">{f.title}</span>
                <span className="block text-sm text-white/65">{f.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* floating product preview */}
      <div className="relative ml-auto w-full max-w-[360px] rotate-[-2deg] rounded-2xl bg-white p-5 text-ink shadow-2xl shadow-black/40">
        <div className="mb-3 flex items-center justify-between">
          <span className="font-serif text-lg font-semibold">Launch plan</span>
          <span className="flex -space-x-2">
            <Avatar user={{ name: "Alice Sharma", email: "alice@ajaia.test" }} size={24} ring />
            <Avatar user={{ name: "Bob Mehta", email: "bob@ajaia.test" }} size={24} ring />
          </span>
        </div>
        <div className="space-y-2">
          <div className="h-2 w-11/12 rounded bg-line" />
          <div className="h-2 w-9/12 rounded bg-line" />
          <div className="flex items-center gap-1.5">
            <div className="h-2 w-5/12 rounded bg-[#ffe8a3]" />
            <div className="h-2 w-4/12 rounded bg-line" />
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2 text-xs text-muted">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" /> Saved just now · Shared with 2
        </div>
      </div>
    </aside>
  );
}
