import Link from "next/link";
import { localMailEnabled, localSignupEnabled } from "../../modules/identity/auth";
import { AccessForm, type AccessView } from "../../ui/access-form";

export const metadata = { title: "Studio access · OpenFlow", referrer: "no-referrer" };

export default async function AccessPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const allowSignup = localSignupEnabled();
  const known = (value: unknown): value is AccessView => typeof value === "string" && ["signup", "request", "forgot", "reset", "verify"].includes(value);
  let view: AccessView = known(params.mode) ? params.mode : "sign-in";
  if (allowSignup && view === "request") view = "signup";
  if (!allowSignup && view === "signup") view = "request";
  const token = typeof params.token === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(params.token) ? params.token : undefined;
  const errors = typeof params.error === "string" && Boolean(params.error);
  let feedback;
  if (view === "verify" && errors) {
    feedback = { error: true, text: params.error === "TOKEN_EXPIRED" ? "Your verification link expired. Request a fresh link below."
      : "This verification link couldn’t be used. Request a fresh link below." };
  } else if (view === "verify" && params.verified === "1") {
    view = "sign-in";
    feedback = { text: "Email verified. You can now sign in." };
  } else if (view === "reset" && (!token || errors)) {
    view = "forgot";
    feedback = { error: true, text: "This password link has expired or was already used. Request a new one below." };
  } else if (params.status === "password-saved") {
    feedback = { text: "Password saved. Sign in with your new password." };
  }
  return <>
    <header className="site-header"><div className="header-inner"><Link className="wordmark" href="/">OpenFlow<span>.</span></Link><Link className="link-line subtle" href="/">Back to home</Link></div></header>
    <main className="auth-main access-main">
      <div className="access-intro">
        <p className="eyebrow">OpenFlow Studio</p>
        <p className="access-display"><span>From first draft</span><span>to final cut.</span></p>
        <ol className="access-edit" aria-label="Studio workflow">
          <li><span>Idea</span><i aria-hidden="true" /></li>
          <li><span>Storyboard</span><i aria-hidden="true" /></li>
          <li><span>Generate</span><i aria-hidden="true" /></li>
          <li><span>Publish</span><i aria-hidden="true" /></li>
        </ol>
      </div>
      <AccessForm key={`${String(params.mode)}:${view}:${String(params.error)}:${String(params.status)}`} view={view} token={token} initial={feedback}
        allowSignup={allowSignup} localMail={localMailEnabled()} />
    </main>
  </>;
}
