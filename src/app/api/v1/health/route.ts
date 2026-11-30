export function GET() {
  // Liveness checks the web process only. Dependency readiness is an operator concern.
  return Response.json(
    { success: true, data: { status: "ok" } },
    {
      headers: {
        "Cache-Control": "no-store",
        "X-Request-Id": crypto.randomUUID(),
      },
    },
  );
}
