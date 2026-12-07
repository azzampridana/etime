import { timeOffApi } from "@/lib/time-off/api";
import { getLeaveLetterPdf } from "@/services/time-off-document.service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ requestId: string }> }) {
  return timeOffApi(async () => {
    const result = await getLeaveLetterPdf((await context.params).requestId, Object.fromEntries(new URL(request.url).searchParams), "ADMIN");
    return new Response(new Uint8Array(result.bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": result.disposition + '; filename="' + result.filename + '"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }, "ADMIN");
}
