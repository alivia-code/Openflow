import Link from "next/link";
import { headers } from "next/headers";
import { AudioLines, Film, Lightbulb, PanelsTopLeft } from "lucide-react";
import { LandingShowcase } from "../ui/motion-example";
import { WorkflowMotion } from "../ui/workflow-motion";
import { availableExamples } from "../modules/rendering/examples";
import { localSignupEnabled } from "../modules/identity/auth";
import { identity } from "../modules/identity/workspace";
import { steps } from "../ui/workflow";

export const dynamic = "force-dynamic";
const descriptions = ["Start with a brief, choose a length, and listen to the narrator.", "Edit the scenes, check what appears on screen, and approve the exact version.", "Follow narration, alignment and rendering as the video comes together.", "Review the MP4 and download it. Instagram publishing is currently unavailable."];
const workflowIcons = [Lightbulb, PanelsTopLeft, AudioLines, Film];
const questions = [
  { title: "Who can use OpenFlow?", answer: "OpenFlow is invite only. Request access to be considered for a private workspace. If you’ve received an invitation, verify your email and sign in." },
  { title: "What video formats can I create?", answer: "OpenFlow is designed for vertical 9:16 videos at 1080 × 1920 and 30 FPS. The studio offers 60- and 90-second project settings and exports MP4." },
  { title: "Can I edit the storyboard before rendering?", answer: "Yes. You can edit the narration, visual style, timing and order of each scene. OpenFlow saves your draft and asks you to approve a specific version before starting a render." },
  { title: "Can I publish directly to Instagram?", answer: "Instagram publishing and scheduling are currently unavailable. When a video passes technical checks, you can preview it and download the MP4 from your workspace." },
];

export default async function Home() {
  const [available, requestHeaders] = await Promise.all([availableExamples(), headers()]);
  const signedIn = Boolean(requestHeaders.has("cookie")
    && await identity(requestHeaders).then(() => true, () => false));
  const signup = localSignupEnabled();
  const start = signedIn ? { url: "/studio", text: "Open studio" }
    : signup ? { url: "/access?mode=signup", text: "Sign up" }
      : { url: "/access?mode=request", text: "Request an invitation" };
  return <>
    <header className="site-header landing-header"><div className="header-inner">
      <Link className="wordmark" href="/" aria-label="OpenFlow home">OpenFlow<span>.</span></Link>
      <nav aria-label="Main"><a href="#how-it-works">How it works</a><a href="#examples">Examples</a><a href="#faq">FAQ</a></nav>
      <div className="actions account-actions">
        {!signedIn && <Link className="button outline" href="/access">Sign in</Link>}
        <Link className="button primary" href={start.url}>{start.text}</Link>
      </div>
    </div></header>
    <main className="landing wrap" id="content">
      <LandingShowcase narrated={available.narrated} start={start}>
        <section className="marketing-section features" aria-labelledby="features-title">
          <div className="section-intro"><div><p className="eyebrow">The studio</p><h2 id="features-title">Stay in control of the cut.</h2></div>
            <p className="subtle">Make creative decisions scene by scene, with a clear path from a first draft to a finished video.</p></div>
          <div className="feature-grid">
            <article className="feature feature-scenes" data-reveal>
              <div className="feature-visual scene-stack" aria-hidden="true">
                <div><b>01</b><span>Opening</span><i /></div><div><b>02</b><span>Explain</span><i /></div><div><b>03</b><span>Takeaway</span><i /></div>
              </div>
              <div><h3>Build the storyboard</h3><p>Write, reorder and refine scenes. Version history keeps the edit you approved.</p></div>
            </article>
            <article className="feature feature-narration" data-reveal>
              <div className="feature-visual narration-art" aria-hidden="true">
                <div className="waveform">{[20, 36, 23, 63, 42, 75, 46, 66, 26, 44, 20, 32, 15].map((height, index) =>
                  <i key={index} style={{ height: `${height}%`, animationDelay: `${index * 36}ms` }} />)}</div>
                <span>Small gains add up.</span>
              </div>
              <div><h3>Put the voice first</h3><p>Hear the approved Indian English voices. Captions and motion cues follow the spoken words.</p></div>
            </article>
            <article className="feature feature-export" data-reveal>
              <div className="feature-visual export-art" aria-hidden="true"><div><span>9:16</span><i /><b>MP4</b></div></div>
              <div><h3>Review before export</h3><p>Watch the finished cut, inspect the technical checks, and download a vertical MP4.</p></div>
            </article>
          </div>
        </section>
        <section className="marketing-section" id="how-it-works" aria-labelledby="how-title">
          <div className="section-intro"><div><p className="eyebrow">Your workflow</p><h2 id="how-title">From idea to publish.</h2></div></div>
          <WorkflowMotion><ol className="workflow-grid">{steps.map((step, index) => {
            const Icon = workflowIcons[index];
            return <li key={step}><span className="workflow-node"><Icon size={22} strokeWidth={1.5} aria-hidden="true" /></span>
              <h3>{step}</h3><p>{descriptions[index]}</p></li>;
          })}</ol></WorkflowMotion>
        </section>
      </LandingShowcase>
      <section className="marketing-section faq-section" id="faq" aria-labelledby="faq-title">
        <div><p className="eyebrow">FAQ</p><h2 id="faq-title">Before you begin.</h2></div>
        <div className="faq-list">{questions.map((question, index) => <details key={question.title}>
          <summary>{question.title}<span aria-hidden="true" /></summary><p>{signup && index === 0 ? "Choose Sign up to create an account and open your own studio. Already have an account? Choose Sign in." : question.answer}</p>
        </details>)}</div>
      </section>
      <section className="landing-cta" aria-labelledby="cta-title" data-reveal>
        <h2 id="cta-title">Bring an idea to the studio.</h2>
        <Link className="button dark" href={start.url}>{start.text} <span aria-hidden>↗</span></Link>
      </section>
    </main>
    <footer className="site-footer landing-footer"><div className="header-inner">
      <Link className="wordmark" href="/" aria-label="OpenFlow home">OpenFlow<span>.</span></Link>
      <nav aria-label="Footer"><a href="#how-it-works">Workflow</a><a href="#examples">Examples</a><a href="#faq">FAQ</a><Link href={signedIn ? "/studio" : "/access"}>{signedIn ? "Open studio" : "Sign in"}</Link></nav>
      <span>Private video studio</span>
    </div></footer>
  </>;
}
