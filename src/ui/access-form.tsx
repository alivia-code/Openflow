"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { authRequest, StudioRequestError } from "./client-api";
import { PasswordInput } from "./password-input";

export type AccessView = "sign-in" | "signup" | "request" | "forgot" | "reset" | "verify";
type Feedback = { text: string; error?: boolean };

const modes = {
  "sign-in": { title: "Sign in", text: "Open your studio and pick up where you left off.", action: "Sign in" },
  signup: { title: "Create your account", text: "Choose a password and set up your personal video studio.", action: "Create account" },
  request: { title: "Request access", text: "OpenFlow is invite only. Tell us where to send your invitation if your request is approved.", action: "Send access request" },
  forgot: { title: "Reset your password", text: "Enter the email you use to sign in.", action: "Send reset link" },
  reset: { title: "Set your password", text: "Choose a password with at least 12 characters.", action: "Save password" },
  verify: { title: "Verify your email", text: "Enter your account email to get a new verification link.", action: "Send verification link" },
} satisfies Record<AccessView, { title: string; text: string; action: string }>;

export function AccessForm({ view: initialView, token, initial, allowSignup, localMail }: {
  view: AccessView; token?: string; initial?: Feedback; allowSignup: boolean; localMail: boolean;
}) {
  const [view, setView] = useState(initialView);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(initial);
  const [email, setEmail] = useState("");
  const [canResend, setCanResend] = useState(false);
  const [complete, setComplete] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const active = modes[view];
  useEffect(() => {
    if (complete || initial || view !== initialView) heading.current?.focus();
  }, [complete, initial, initialView, view]);

  async function send(action: AccessView) {
    const data = new FormData(form.current!);
    const cleanEmail = email.trim().toLowerCase();
    setBusy(true);
    setFeedback(undefined);
    try {
      if (action === "signup") {
        await authRequest("local-signup", { name: data.get("name"), email: cleanEmail, password: data.get("password") });
        setView("verify");
        setFeedback({ text: "If this address needs verification, open the link in runs/local-mail, then sign in." });
      } else if (action === "sign-in") {
        await authRequest("sign-in/email", { email: cleanEmail, password: data.get("password") });
        window.location.assign("/studio");
      } else if (action === "reset") {
        await authRequest("reset-password", { token, newPassword: data.get("password") });
        window.location.replace("/access?status=password-saved");
      } else if (action === "forgot") {
        await authRequest("request-password-reset", { email: cleanEmail, redirectTo: window.location.origin + "/access?mode=reset" });
        setFeedback({ text: localMail ? "If the email is registered, a password reset link is in the local mail folder at runs/local-mail."
          : "Check your inbox for a password reset link. We only send one to registered addresses." });
      } else if (action === "verify") {
        await authRequest("send-verification-email", { email: cleanEmail, callbackURL: "/access?mode=verify&verified=1" });
        setFeedback({ text: localMail ? "If the account still needs verification, look for the verification link in runs/local-mail."
          : "Check your inbox for the verification link. A link is sent only if your account still needs verification." });
      } else {
        await authRequest("access-request", { email: cleanEmail, name: data.get("name") });
        setComplete(true);
      }
    } catch (error) {
      if (error instanceof StudioRequestError && error.code === "EMAIL_NOT_VERIFIED") setCanResend(true);
      setFeedback({ text: error instanceof Error ? error.message : "Please try again.", error: true });
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy) void send(view);
  }

  if (complete) return <section className="surface auth-card" aria-labelledby="access-title">
    <p className="eyebrow access-eyebrow"><span className="dot" /> Invitation required</p>
    <h1 ref={heading} tabIndex={-1} id="access-title">Request received</h1>
    <p className="subtle" role="status">Your request is ready for review. Once you receive an invitation, verify your email and sign in.</p>
    <Link className="button primary auth-return" href="/access">Back to sign in</Link>
  </section>;

  return <section className="surface auth-card" aria-labelledby="access-title">
    {(view === "sign-in" || view === "signup") && allowSignup && <nav className="access-tabs" aria-label="Account">
      <Link href="/access" aria-current={view === "sign-in" ? "page" : undefined}>Sign in</Link>
      <Link href="/access?mode=signup" aria-current={view === "signup" ? "page" : undefined}>Sign up</Link>
    </nav>}
    <h1 ref={heading} tabIndex={-1} id="access-title">{active.title}</h1>
    <p className="subtle">{active.text}</p>
    <form ref={form} onSubmit={submit} className="form-stack" aria-busy={busy}>
      {(view === "signup" || view === "request") && <label>Name<input name="name" autoComplete="name" required maxLength={100} /></label>}
      {view !== "reset" && <label>Email<input name="email" type="email" autoComplete="email" required maxLength={255}
        value={email} onChange={event => { setEmail(event.target.value); setCanResend(false); }} placeholder="name@example.com" /></label>}
      {(view === "sign-in" || view === "signup" || view === "reset") && <PasswordInput label={view === "sign-in" ? "Password" : "Choose a password"}
        name="password" autoComplete={view === "sign-in" ? "current-password" : "new-password"} required minLength={view === "sign-in" ? undefined : 12} maxLength={128} />}
      {view === "signup" && <p className="subtle access-hint">Use at least 12 characters.</p>}
      {feedback && <p className={feedback.error ? "notice error" : "notice"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {canResend && view === "sign-in" && <button className="button outline" type="button" disabled={busy} onClick={() => void send("verify")}>Resend verification link</button>}
      <button className="button primary" disabled={busy}>{busy ? "Please wait…" : active.action}</button>
    </form>
    <nav className="auth-navigation" aria-label="Access options">
      {view === "sign-in" ? <>
        <Link href="/access?mode=forgot">Forgot password?</Link>
        <Link href="/access?mode=verify">Resend verification email</Link>
        {!allowSignup && <Link href="/access?mode=request">Request an invitation</Link>}
      </> : view !== "signup" && <Link href="/access">Back to sign in</Link>}
    </nav>
  </section>;
}
