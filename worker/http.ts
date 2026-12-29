export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

export function error(message: string, status: number) {
  return json({ error: message }, status);
}

// Content-Length may be absent. Enforce the bound before decoding streamed JSON.
export async function parseBody(req: Request, limit: number) {
  if (req.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json")
    return error("Send JSON.", 415);
  if (Number(req.headers.get("Content-Length")) > limit) return error("Request too large.", 413);
  const stream = req.body?.getReader();
  if (!stream) return error("Expected a JSON object.", 400);
  const decoder = new TextDecoder();
  let bytes = 0,
    text = "";
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await stream.cancel();
      return error("Request too large.", 413);
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    const data: unknown = JSON.parse(text + decoder.decode());
    if (data && typeof data === "object" && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {
    /* Handled below. */
  }
  return error("Expected a JSON object.", 400);
}
