import { stat } from "node:fs/promises";
import { join } from "node:path";

export const exampleClips = {
  editorial: { path: join(/* turbopackIgnore: true */ process.cwd(), "out", "editorial-test.mp4") },
  narrated: { path: join(/* turbopackIgnore: true */ process.cwd(), "runs", "stage-c", "editorial-narrated.mp4") },
} as const;

export type ExampleClip = keyof typeof exampleClips;
export async function availableExamples() {
  const entries = await Promise.all((Object.keys(exampleClips) as ExampleClip[]).map(async name => [
    name, await stat(exampleClips[name].path).then(file => file.isFile() && file.size > 0).catch(() => false),
  ] as const));
  return Object.fromEntries(entries) as Record<ExampleClip, boolean>;
}
