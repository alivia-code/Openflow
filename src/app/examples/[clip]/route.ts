import { exampleClips, type ExampleClip } from "../../../modules/rendering/examples.ts";
import { serveMp4 } from "../../../modules/rendering/media.ts";
import { ApiError, apiResponse } from "../../../shared/api.ts";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ clip: string }> }) {
  const { clip } = await context.params;
  try {
    if (!Object.hasOwn(exampleClips, clip)) throw new ApiError("NOT_FOUND");
    const sample = clip as ExampleClip;
    const example = exampleClips[sample];
    return await serveMp4(request, example.path, { filename: `openflow-${sample}.mp4` });
  } catch (error) {
    return apiResponse({ sensitive: true }).failure(error);
  }
}
