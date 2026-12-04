import { headers } from "next/headers";
import { ObjectId } from "mongodb";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { workspaceIdentity } from "../../../modules/identity/workspace.ts";
import { listProjects } from "../../../modules/projects/library.ts";
import { readDashboard } from "../../../modules/projects/dashboard.ts";
import { projectRepository, visibleProjectStages } from "../../../modules/projects/repository.ts";
import { storyboard } from "../../../modules/projects/storyboard.ts";
import { findStoryboardJob, findVideo, isCacheStoryboard, jobDTO, localEntitlement, reviewReady, videoDTO, type Video } from "../../../modules/rendering/jobs.ts";
import { ApiError } from "../../../shared/api.ts";
import { IdeaForm, ProjectActions, SettingsForm, SignOut } from "../../../ui/studio-forms";
import { StoryboardEditor } from "../../../ui/storyboard-editor";
import { steps } from "../../../ui/workflow";
import { GeneratePanel, ReviewPanel } from "../../../ui/render-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your studio · OpenFlow" };
const sections = [
  { key: "overview", label: "Overview", href: "/studio" },
  { key: "videos", label: "My Videos", href: "/studio/videos" },
  { key: "new", label: "Create video", href: "/studio/new" },
  { key: "calendar", label: "Calendar", href: "/studio/calendar" },
  { key: "settings", label: "Settings", href: "/studio/settings" },
] as const;

function StudioHeader({ active }: { active: string }) {
  return <header className="site-header studio-header"><div className="header-inner">
    <Link className="wordmark" href="/studio">OpenFlow<span>.</span></Link>
    <nav aria-label="Studio">{sections.map(section => (
      <Link key={section.key} href={section.href} aria-current={active === section.key ? "page" : undefined}>{section.label}</Link>
    ))}<SignOut /></nav>
  </div></header>;
}

const label = (value: string) => ({
  draft: "Draft", storyboard_ready: "Storyboard", generating: "Generating", review_required: "Ready to review", approved: "Approved", archived: "Archived",
}[value] ?? value.replaceAll("_", " "));

function projectStep(status: string) {
  if (status === "review_required" || status === "approved") return "publish";
  return status === "generating" ? "generate" : "storyboard";
}

function resumeProject(project: { id: string; status: string }) {
  return `/studio/project/${project.id}/${projectStep(project.status)}`;
}

export default async function StudioPage({ params, searchParams }: {
  params: Promise<{ view?: string[] }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { view = [] } = await params;
  const query = await searchParams;
  const [section = "overview", id, requested = "idea"] = view;
  if (!["overview", "videos", "calendar", "settings", "new", "project"].includes(section)) notFound();
  let ctx;
  try { ctx = await workspaceIdentity(new Headers(await headers())); } catch (error) {
    if (error instanceof ApiError && error.code === "UNAUTHENTICATED") redirect("/access");
    return <><StudioHeader active="" /><main className="wrap studio"><div className="surface stack"><h1>Studio unavailable</h1>
      <p role="alert">{error instanceof ApiError && error.code === "ACCESS_PENDING"
        ? "Verify the email address on your invitation, then sign in again."
        : error instanceof ApiError && ["ACCESS_DISABLED", "FORBIDDEN"].includes(error.code)
        ? "This account no longer has access to the studio."
        : "The studio couldn’t connect. Try again in a moment."}</p><Link className="link-line" href="/access">Back to sign in</Link></div></main></>;
  }
  const wid = ctx.workspaceId.toHexString();
  const workspace = { id: wid, name: ctx.workspace.name, timezone: ctx.workspace.timezone, defaults: ctx.workspace.defaults, revision: ctx.workspace.revision };
  const prefs = await ctx.db.collection("userPreferences").findOne({ userId: ctx.user.id });
  const user = { name: ctx.user.name, email: ctx.user.email };
  const onboarding = prefs?.uiPreferences?.onboarded !== true;
  if (onboarding && section !== "settings") redirect("/studio/settings?onboarding=1");
  const shell = (active: string, children: React.ReactNode) => <><StudioHeader active={active} /><main className="wrap studio">{children}</main></>;

  if (section === "settings") return shell(section, <>
    <div className="studio-heading"><div><h1>{onboarding ? "Set up your studio" : "Settings"}</h1><p className="subtle">Manage your account and choose defaults for new videos.</p></div></div>
    <SettingsForm workspace={workspace} user={user} preferenceRevision={prefs?.revision ?? 1} onboarding={onboarding} />
  </>);

  if (section === "calendar") {
    const upcoming = await ctx.db.collection("publishRecords").aggregate<{ _id: ObjectId; status: string; scheduledAt?: Date; metadata?: { caption?: string } }>([
      { $match: { workspaceId: ctx.workspaceId, status: { $in: ["scheduled", "held", "ready", "published"] } } },
      ...visibleProjectStages(ctx.workspaceId),
      { $sort: { scheduledAt: 1, _id: 1 } }, { $limit: 40 }, { $project: { status: 1, scheduledAt: 1, "metadata.caption": 1 } },
    ]).toArray();
    const format = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: workspace.timezone });
    return shell(section, <><div className="studio-heading"><div><h1>Calendar</h1><p className="subtle">{workspace.timezone}</p></div></div>
      <div className="surface stack">{upcoming.length ? upcoming.map(item => <div className="project-row" key={String(item._id)}><strong>{item.metadata?.caption || "Instagram Reel"}</strong>
        <span className="tag">{item.status}</span>{item.scheduledAt instanceof Date && <time dateTime={item.scheduledAt.toISOString()}>{format.format(item.scheduledAt)}</time>}</div>)
        : <><h2>No publications scheduled</h2><p className="subtle">Instagram publishing is currently unavailable. Finished videos can still be downloaded from your library.</p></>}</div></>);
  }

  if (section === "overview") {
    const { counts, recentProjects, activeJobs, upcomingPosts, connections, usage } = await readDashboard(ctx);
    const recent = recentProjects[0];
    const nextPost = upcomingPosts[0];
    const summary = [
      { title: "Drafts", value: counts.draft, detail: "Ideas and storyboards" },
      { title: "Rendering", value: counts.processing, detail: "Videos in progress" },
      { title: "Ready to watch", value: counts.ready, detail: "Rendered videos" },
    ];
    const total = summary.reduce((sum, item) => sum + item.value, 0);
    return shell(section, <>
      <div className="studio-heading"><div><p className="eyebrow">{workspace.name}</p><h1>Your studio</h1></div>
        <Link className="button primary" href="/studio/new">Create video <span aria-hidden>↗</span></Link></div>
      <section className="studio-start surface" aria-labelledby="studio-start-title">
        <div className="stack">
          <p className="eyebrow">{recent ? "Continue editing" : "Make your first video"}</p>
          <h2 id="studio-start-title">{recent?.title ?? "Give an idea a story."}</h2>
          <p className="subtle">{recent ? `${label(recent.status)} · ${recent.settings.durationSec} seconds · Vertical video`
            : "Start with a topic and a takeaway, then write the narration and shape the scenes for a vertical video."}</p>
          <div className="actions"><Link className="button dark" href={recent ? resumeProject(recent) : "/studio/new"}>
            {recent ? "Open project" : "Start a video"} <span aria-hidden>↗</span></Link>
            {!recent && <Link className="link-line" href="/#examples">See a narrated example</Link>}</div>
        </div>
        <ol className="studio-start-steps" aria-label="Video creation steps">{steps.map(step => <li key={step}
          aria-current={step.toLowerCase() === (recent ? projectStep(recent.status) : "idea") ? "step" : undefined}>{step}</li>)}</ol>
      </section>
      <dl className="studio-summary">{summary.map(item => <div className="surface studio-stat" key={item.title}>
        <dt>{item.title}</dt><dd>{item.value}</dd><dd className="subtle">{item.detail}
          <span className="studio-stat-meter" aria-hidden="true"><i style={{ width: `${total ? item.value / total * 100 : 0}%` }} /></span>
        </dd></div>)}</dl>
      <div className="split studio-overview">
        <section className="surface stack" aria-labelledby="recent-title">
          <div className="panel-title"><h2 id="recent-title">Recent projects</h2><Link className="link-line" href="/studio/videos">My Videos</Link></div>
          {recentProjects.length ? <div>{recentProjects.slice(0, 5).map(project => <Link className="project-row" key={project.id} href={resumeProject(project)}>
            <strong>{project.title}</strong><span className="tag">{label(project.status)}</span><span aria-hidden>↗</span></Link>)}</div>
            : <p className="subtle">Your saved projects will appear here.</p>}
        </section>
        <div className="stack">
          {activeJobs.length > 0 && <section className="surface stack" aria-label="Generation activity">
            <h2>Generation</h2>{activeJobs.map(job => <Link className="project-row" key={job.id} href={`/studio/project/${job.projectId}/generate`}>
              <strong>{recentProjects.find(project => project.id === job.projectId)?.title ?? "Video generation"}</strong>
              <span className="tag">{job.status === "held" ? "Needs attention" : label(job.status)}</span></Link>)}
          </section>}
          <section className="surface stack" aria-labelledby="upcoming-title">
            <div className="panel-title"><h2 id="upcoming-title">Upcoming</h2><Link className="link-line" href="/studio/calendar">Calendar</Link></div>
            <p className="subtle">{nextPost?.caption || (counts.scheduled ? `${counts.scheduled} scheduled publications` : "No publications scheduled.")}</p>
            <div className="project-row">
              <strong>Instagram Reels</strong>
              <span className="tag">{connections[0]?.status ? label(connections[0].status) : "Not connected"}</span>
            </div>
            <p className="subtle">Local renders recorded: <span className="mono">{usage.rendersUsed}</span></p>
            <Link className="link-line" href="/studio/settings">Instagram connection settings</Link>
          </section>
        </div>
      </div>
    </>);
  }

  if (section === "videos") {
    const params = new URLSearchParams();
    for (const field of ["q", "status", "sort", "cursor"]) if (query[field]) params.set(field, query[field]!);
    const { data, pagination } = await listProjects(ctx, params).catch(error => {
      if (error instanceof ApiError && ["INVALID_CURSOR", "VALIDATION_FAILED"].includes(error.code)) redirect("/studio/videos");
      throw error;
    });
    const nextParams = new URLSearchParams(params);
    if (pagination.nextCursor) nextParams.set("cursor", pagination.nextCursor);
    const hasFilters = Boolean(query.q || query.status || (query.sort && query.sort !== "updatedAt_desc") || query.cursor);
    return shell(section, <>
      <div className="studio-heading"><div><h1>My Videos</h1><p className="subtle">{workspace.name}</p></div><Link className="button primary" href="/studio/new">Create video <span aria-hidden>↗</span></Link></div>
      <section className="surface stack" aria-label="Projects">
        <div className="panel-title"><h2>Project library</h2>{hasFilters && <Link className="link-line" href="/studio/videos">Clear filters</Link>}</div>
        <form action="/studio/videos" className="filters">
          <label>Search titles<input type="search" name="q" defaultValue={query.q} maxLength={100} placeholder="Project title" /></label>
          <label>Status<select name="status" defaultValue={query.status ?? ""}><option value="">Active projects</option>
            {["draft", "storyboard_ready", "generating", "review_required", "approved", "archived"].map(status => <option key={status} value={status}>{label(status)}</option>)}</select></label>
          <label>Sort<select name="sort" defaultValue={query.sort ?? "updatedAt_desc"}><option value="updatedAt_desc">Recently updated</option><option value="createdAt_desc">Recently created</option><option value="title_asc">Title</option></select></label>
          <button className="button outline">Apply</button>
        </form>
        {data.length ? <div className="project-list">{data.map(project => <div className="project-list-item" key={project.id}>
          <Link className="project-row" href={`/studio/project/${project.id}/idea`}>
            <strong>{project.title}</strong><span className="tag">{label(project.status)}</span><span className="mono">{project.settings.durationSec}s</span><span aria-hidden>↗</span>
          </Link>
          <ProjectActions wid={wid} project={{ id: project.id, status: project.status, revision: project.revision }} compact />
        </div>)}</div>
          : <p className="subtle">{query.q || query.status ? "No projects match these filters." : "Your videos and drafts will appear here."}</p>}
        {(query.cursor || pagination.nextCursor) && <div className="actions">
          {query.cursor && <Link className="button outline" href={`/studio/videos?${new URLSearchParams([...params.entries()].filter(([k]) => k !== "cursor"))}`}>First page</Link>}
          {pagination.nextCursor && <Link className="button outline" href={`/studio/videos?${nextParams}`}>Next page</Link>}
        </div>}
      </section>
    </>);
  }

  if (section === "new") return shell(section, <>
    <p className="studio-breadcrumb"><Link className="link-line" href="/studio/videos">← Back to My Videos</Link></p>
    <div className="split"><div><h1>Start with an idea</h1><p className="hero-text">What should your viewer understand by the end?</p></div><IdeaForm wid={wid} defaults={workspace.defaults} /></div>
  </>);
  if (!id || !steps.some(step => step.toLowerCase() === requested)) notFound();
  let project;
  try { project = await projectRepository(ctx.db, { workspaceId: wid, actorId: ctx.user.id }).get(id); } catch (error) {
    if (error instanceof ApiError && ["VALIDATION_FAILED", "NOT_FOUND"].includes(error.code)) notFound();
    throw error;
  }
  const service = storyboard(ctx, id);
  const draft = await service.get().catch(error => { if (error instanceof ApiError && error.code === "NOT_FOUND") return null; throw error; });
  const reviewed = await service.current();
  const storyVersions = requested === "storyboard" ? (await service.versions()).map(({ id, versionNo }) => ({ id, versionNo })) : [];
  const projectId = new ObjectId(project.id);
  const approved = reviewed?.approval?.decision === "approved" ? reviewed.version : undefined;
  const job = requested === "generate" && approved ? await findStoryboardJob(ctx.db, ctx.workspaceId, projectId, approved) : null;
  const permitted = requested === "generate" && approved && (isCacheStoryboard(approved.content)
    || (process.env.OPENFLOW_FREE_QA_CAP === "1400" && Boolean(process.env.GEMINI_API_KEY)
      && !await ctx.db.collection("usageCounters").findOne({ periodKey: localEntitlement })));
  const versions = requested === "publish" ? await ctx.db.collection<Video>("videoVersions").find({ workspaceId: ctx.workspaceId, projectId }).sort({ createdAt: -1 }).limit(20).toArray() : [];
  const videoId = query.version ?? project.latestVideoVersionId;
  let quality = null;
  if (requested === "publish" && videoId) {
    try { quality = await findVideo(ctx, projectId, videoId); }
    catch (error) { if (error instanceof ApiError && ["NOT_FOUND", "VALIDATION_FAILED"].includes(error.code)) notFound(); throw error; }
  }
  const prefix = `/studio/project/${id}`;
  return shell("videos", <>
    <p className="studio-breadcrumb"><Link className="link-line" href="/studio/videos">← Back to My Videos</Link></p>
    <nav className="steps" aria-label="Create video">{steps.map(step => <Link key={step} href={`${prefix}/${step.toLowerCase()}`} aria-current={requested === step.toLowerCase() ? "page" : undefined}>{step}</Link>)}</nav>
    {requested !== "idea" && <div className="studio-heading"><div><h1>{requested === "publish" ? "Review and publish" : requested === "generate" ? "Generate video" : "Storyboard"}</h1><p className="subtle">{project.title}</p></div></div>}
    {requested === "idea" && <IdeaForm key={id} wid={wid} defaults={workspace.defaults} project={project}>
      <div className="surface stack"><h2>Your brief</h2><p className="subtle">Choose a length and preview your narrator before shaping the scenes.</p>
        <Link className="button outline" href={`${prefix}/storyboard`}>Open storyboard</Link></div>
    </IdeaForm>}
    {requested === "storyboard" && <StoryboardEditor wid={wid} project={project} initial={draft} versions={storyVersions} approved={reviewed?.approval?.decision === "approved"} />}
    {requested === "generate" && <GeneratePanel key={approved ? `${approved.id}:${approved.contentEpoch}` : id} wid={wid} pid={id}
      approved={approved ? { id: approved.id, contentEpoch: approved.contentEpoch } : undefined}
      initial={job ? jobDTO(job, ctx) : undefined} permitted={Boolean(permitted)} preview={reviewed?.version.content.scenes[0]?.props ?? draft?.content.scenes[0]?.props} />}
    {requested === "publish" && (quality ? <>
      {versions.length > 1 && <nav className="actions" aria-label="Video versions">{versions.map((version, index) =>
        <Link key={version._id.toHexString()} className="button outline" href={`${prefix}/publish?version=${version._id}`}>Version {versions.length - index}</Link>)}</nav>}
      <ReviewPanel wid={wid} pid={id} video={videoDTO(quality.video)} latest={videoId === project.latestVideoVersionId && project.contentEpoch === quality.video.contentEpoch}
        report={{ id: quality.report._id.toHexString(), hash: quality.report.hash, qaRevision: quality.report.qaRevision, state: quality.report.state, checks: quality.report.checks, ready: reviewReady(quality.report) }} />
    </> : <section className="surface stack"><h2>No rendered video yet</h2>
      <p className="subtle">Once generation is complete, preview and download your video here.</p><Link className="link-line" href={`${prefix}/generate`}>Go to generation</Link></section>)}
  </>);
}

