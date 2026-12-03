import { z } from "zod";
import { durations, voiceKeys } from "./validation.ts";
import { phraseMatches, speechTokens } from "./speech-phrases.mjs";

const text = (max: number) => z.string().trim().max(max);
const sceneId = z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/);
const sourceUrl = z.url({ protocol: /^https$/ }).max(1024).refine(value => {
  const url = new URL(value);
  return !url.username && !url.password;
});
const scene = z.strictObject({
  sceneId, narration: text(280), estimatedDurationMs: z.number().int().min(1000).max(45000),
  component: z.enum(["TitleScene", "StatementScene", "ChartScene"]), componentVersion: z.literal(1),
  props: z.strictObject({ heading: text(100), onScreenText: text(150), values: z.array(z.number().positive().max(1_000_000)).max(5).default([]) }),
  elements: z.array(z.strictObject({ id: sceneId, type: z.enum(["text", "chart"]) })).max(2).default([]),
  events: z.array(z.strictObject({
    id: sceneId, targetId: sceneId, action: z.literal("reveal"),
    anchor: z.strictObject({ kind: z.literal("phrase"), phrase: text(80).min(1), occurrence: z.number().int().min(1).max(280) }),
    durationMs: z.number().int().min(100).max(1500),
  })).max(1).default([]),
  assetIds: z.array(z.never()).length(0).default([]),
  claims: z.array(z.strictObject({ id: sceneId, text: text(240), sourceIds: z.array(sceneId).max(4),
    status: z.literal("unverified") })).max(4).default([]),
  sources: z.array(z.strictObject({ id: sceneId, url: sourceUrl, title: text(150) })).max(4).default([]),
});

export const storyboardContentSchema = z.strictObject({
  schemaVersion: z.literal(1), title: text(150).min(1), locale: z.literal("en-IN"), durationSec: z.literal(durations),
  aspectRatio: z.literal("9:16"), themeKey: z.literal("editorial"),
  voice: z.strictObject({ key: z.enum(voiceKeys), settingsHash: z.string().regex(/^[a-f0-9]{64}$/) }),
  scenes: z.array(scene).max(12),
}).refine(value => new Set(value.scenes.map(item => item.sceneId)).size === value.scenes.length);

export type StoryboardContent = z.infer<typeof storyboardContentSchema>;
export type StoryboardScene = z.infer<typeof scene>;
export type StoryboardIssue = { code: string; path: string; sceneId?: string; severity: "critical" | "warning"; message: string };

export function storyboardIssues(content: StoryboardContent): StoryboardIssue[] {
  const issues: StoryboardIssue[] = [];
  if (!content.scenes.length) issues.push({ code: "SCENE_REQUIRED", path: "scenes", severity: "critical", message: "Add at least one scene." });
  if (content.scenes.reduce((sum, item) => sum + item.estimatedDurationMs, 0) !== content.durationSec * 1000) {
    issues.push({ code: "DURATION_MISMATCH", path: "scenes", severity: "critical", message: `Scene durations must total ${content.durationSec} seconds.` });
  }
  content.scenes.forEach((item, index) => {
    const add = (code: string, field: string, message: string, severity: StoryboardIssue["severity"] = "critical") =>
      issues.push({ code, path: `scenes.${index}.${field}`, sceneId: item.sceneId, severity, message });
    if (!item.props.heading) add("HEADING_REQUIRED", "props.heading", "Enter a scene heading.");
    if (!item.narration) add("NARRATION_REQUIRED", "narration", "Write narration for this scene.");
    if (item.component === "ChartScene" && item.props.values.length < 2) add("CHART_VALUES_REQUIRED", "props.values", "Enter at least two chart values.");
    if (item.events.some(event => !item.elements.some(element => element.id === event.targetId)
      || phraseMatches(speechTokens(item.narration), event.anchor.phrase).length < event.anchor.occurrence)) {
      add("UNRESOLVED_ANCHOR", "events", "Choose a cue phrase and occurrence that appear in the narration.");
    }
    if (item.claims.length) add("CLAIM_UNVERIFIED", "claims", "Review evidence for the factual claims in this scene.", "warning");
  });
  return issues;
}
