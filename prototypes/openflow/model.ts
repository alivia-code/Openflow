export const privateMediaDirectory = "runs/prototype-draft/media";
export const steps = ["idea", "storyboard", "generate", "publish"] as const;
export type Step = typeof steps[number];
export type Scene = { id: string; title: string; narration: string; visual: string; seconds: number };
export type Draft = {
  id: string;
  title: string;
  brief: string;
  duration: 60 | 90;
  voice: "male" | "female";
  scenes: Scene[];
  storyboardApproved: boolean;
  job: "idle" | "running" | "held" | "cancelled" | "ready";
  progress: number;
  videoApproved: boolean;
  publishText: string;
  post?: { status: "scheduled" | "held" | "published" | "cancelled"; at: string };
  scenario: "normal" | "hold";
  archived?: boolean;
};

export const editorialScenes: Scene[] = [
  { id: "opening", title: "The opening question", narration: "Ever wondered why savings seem to grow faster over time?", visual: "Bring in the title on the first phrase.", seconds: 16 },
  { id: "chart", title: "Show the pattern", narration: "Start with a hundred. As the balance grows, each year’s interest is calculated on more.", visual: "Grow each bar as its year is mentioned.", seconds: 28 },
  { id: "takeaway", title: "One takeaway", narration: "Over time, the returns generate their own returns. That’s compound interest.", visual: "Settle the chart and reveal the key sentence.", seconds: 16 },
];

export function newDraft(id: string, title = ""): Draft {
  return { id, title, brief: "", duration: 60, voice: "female", scenes: [], storyboardApproved: false, job: "idle", progress: 0, videoApproved: false, scenario: "normal", publishText: "" };
}

export const sample: Draft = { ...newDraft("interest", "How interest compounds"), brief: "Explain why savings grow faster over time using a simple bar chart.", scenes: editorialScenes, publishText: "A short look at how interest builds on interest." };

export function currentStep(draft: Draft): Step {
  if (draft.job === "ready") return "publish";
  if (draft.storyboardApproved) return "generate";
  return draft.scenes.length ? "storyboard" : "idea";
}

export function creativeEdit(draft: Draft, changes: Partial<Pick<Draft, "title" | "brief" | "duration" | "voice" | "scenes">>): Draft {
  const { scenes } = changes;
  const scenesChanged = scenes !== undefined && (
    scenes.length !== draft.scenes.length || scenes.some((scene, index) => {
      const previous = draft.scenes[index];
      return scene.id !== previous.id || scene.title !== previous.title || scene.narration !== previous.narration
        || scene.visual !== previous.visual || scene.seconds !== previous.seconds;
    })
  );
  const materialChange = scenesChanged || (["brief", "duration", "voice"] as const)
    .some(field => changes[field] !== undefined && changes[field] !== draft[field]);
  if (!materialChange) return { ...draft, ...changes };
  return { ...draft, ...changes, storyboardApproved: false, videoApproved: false, job: "idle", progress: 0, post: draft.post?.status === "scheduled" ? { ...draft.post, status: "held" } : draft.post };
}
