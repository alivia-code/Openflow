import { apiResponse } from "../../../../shared/api.ts";

export const dynamic = "force-dynamic";

export function GET() {
  // Liveness checks the web process only. Dependency readiness is an operator concern.
  return apiResponse().success({ status: "ok" });
}
