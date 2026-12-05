import { HttpError } from "../types.ts";

const BASE_HEADERS: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...BASE_HEADERS, ...extraHeaders },
  });
}

export function jsonError(message: string, status: number, extra: Record<string, unknown> = {}): Response {
  return json({ error: message, ...extra }, status);
}

/**
 * Reads a JSON body safely: rejects oversized and malformed bodies with proper
 * 4xx responses instead of letting JSON.parse crash into a generic 500.
 */
export async function readJson(request: Request, maxBytes = 16_384): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new HttpError(413, "Request body is too large.");

  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, "Request body is too large.");

  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

export function methodNotAllowed(): Response {
  return jsonError("Method not allowed.", 405);
}
