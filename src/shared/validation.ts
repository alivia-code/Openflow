import { z } from "zod";

export const accessStatuses = ["pending", "approved", "denied", "disabled"] as const;
export const platformRoles = ["user", "operator"] as const;
export const workspaceStatuses = ["active", "archived", "deleting", "deleted"] as const;
export const workspaceRoles = ["owner", "admin", "editor", "reviewer", "viewer"] as const;
export const membershipStatuses = ["active", "revoked"] as const;
export const projectStatuses = ["draft", "storyboard_ready", "generating", "review_required", "approved", "failed", "cancelled", "blocked", "archived"] as const;

export const voiceKeys = ["gemini_indian_english_male", "gemini_indian_english_female"] as const;
export const durations = [60, 90] as const;
export const projectBounds = { title: 150, brief: 10_000, audience: 200, tone: 100 } as const;
export const int32Max = 2_147_483_647;
export const revisionSchema = z.number().int().min(1).max(int32Max);
export const objectIdSchema = z.string().regex(/^[0-9a-f]{24}$/i).transform(value => value.toLowerCase());
export const userIdSchema = z.string().min(1).max(255);
export const timezoneSchema = z.string().max(80).refine(value => {
  if (!/^[a-z][a-z0-9_+/-]*$/i.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
});

export const projectSettingsSchema = z.strictObject({
  locale: z.literal("en-IN"),
  voiceKey: z.enum(voiceKeys),
  durationSec: z.literal(durations),
  aspectRatio: z.literal("9:16"),
  themeKey: z.literal("editorial"),
  audience: z.string().trim().min(1).max(projectBounds.audience).optional(),
  tone: z.string().trim().min(1).max(projectBounds.tone).optional(),
});

export const workspaceDefaultsSchema = projectSettingsSchema.omit({ locale: true }).extend({ language: z.literal("en-IN") }).strict();
export const createProjectSchema = z.strictObject({
  title: z.string().trim().min(1).max(projectBounds.title),
  brief: z.string().trim().min(1).max(projectBounds.brief),
  settings: projectSettingsSchema.partial().optional(),
});
export const patchProjectSchema = createProjectSchema.partial().refine(value => Object.keys(value).length > 0);
export const pageInputSchema = z.strictObject({
  limit: z.string().regex(/^[0-9]{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional().default(20),
  cursor: z.string().min(1).max(2_048).optional(),
});
