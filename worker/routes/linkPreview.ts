import { json, jsonError, methodNotAllowed } from "../lib/http.ts";

const MAX_URL_LENGTH = 2048;
const MAX_HTML_BYTES = 320_000;
const FETCH_TIMEOUT_MS = 4500;

type ParsedTarget = { url: URL } | { error: string };

function parsePublicUrl(raw: string): ParsedTarget {
  if (!raw || raw.length > MAX_URL_LENGTH) return { error: "That link is too long." };

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { error: "That link is not a valid URL." };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { error: "Only public HTTP and HTTPS links can be previewed." };
  }
  if (url.username || url.password || url.port) {
    return { error: "This link cannot be previewed for security reasons." };
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const looksLikeIp = host.startsWith("[") || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
  const blockedHost = !host.includes(".") ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host === "metadata.google.internal";

  if (looksLikeIp || blockedHost) {
    return { error: "Private and local network addresses cannot be previewed." };
  }

  url.hash = "";
  return { url };
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_match, code: string) => {
      const number = Number(code);
      return Number.isFinite(number) && number >= 0 && number <= 0x10ffff
        ? String.fromCodePoint(number)
        : "";
    })
    .replace(/&#x([\da-f]+);/gi, (_match, code: string) => {
      const number = Number.parseInt(code, 16);
      return Number.isFinite(number) && number >= 0 && number <= 0x10ffff
        ? String.fromCodePoint(number)
        : "";
    })
    .trim();
}

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  const pattern = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(tag)) !== null) {
    result[match[1].toLowerCase()] = decodeHtml(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return result;
}

function metadata(html: string, target: URL) {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const values: Record<string, string> = {};

  for (const tag of tags) {
    const attrs = attributes(tag);
    const key = (attrs.property || attrs.name || "").toLowerCase();
    if (key && attrs.content && !values[key]) values[key] = attrs.content;
  }

  const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] ?? "";
  const title = values["og:title"] || values["twitter:title"] || decodeHtml(titleTag.replace(/<[^>]*>/g, " "));
  const description = values["og:description"] || values.description || values["twitter:description"] || "";
  const rawImage = values["og:image:secure_url"] || values["og:image"] || values["twitter:image"] || "";
  let image: string | undefined;

  if (rawImage) {
    try {
      const resolved = new URL(rawImage, target);
      const safeImage = parsePublicUrl(resolved.href);
      if (!("error" in safeImage)) image = safeImage.url.href;
    } catch {
      // Invalid image metadata is ignored; the domain card remains useful.
    }
  }

  return {
    title: title.slice(0, 180) || undefined,
    description: description.slice(0, 280) || undefined,
    image,
    domain: target.hostname.replace(/^www\./, ""),
  };
}

async function readLimited(response: Response): Promise<string | null> {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_HTML_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

export async function handleLinkPreview(
  request: Request,
  url: URL,
  fetcher: typeof fetch = fetch
): Promise<Response> {
  if (request.method !== "GET") return methodNotAllowed();

  const parsed = parsePublicUrl(url.searchParams.get("url") ?? "");
  if ("error" in parsed) return jsonError(parsed.error, 400);

  try {
    const response = await fetcher(parsed.url.href, {
      method: "GET",
      redirect: "manual",
      headers: {
        Accept: "text/html,application/xhtml+xml;q=0.9",
        "User-Agent": "MIZAKI-LinkPreview/1.0",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    // Redirects are deliberately not followed: each new destination would need its own
    // public-address validation before MIZAKI could safely request it.
    if (!response.ok || response.status >= 300 && response.status < 400) {
      return jsonError("This site does not allow a safe preview.", 422);
    }

    const declaredSize = Number(response.headers.get("content-length") || 0);
    if (Number.isFinite(declaredSize) && declaredSize > MAX_HTML_BYTES) {
      return jsonError("This page is too large to preview.", 413);
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
      return jsonError("This link does not provide a web-page preview.", 415);
    }

    const html = await readLimited(response);
    if (html === null) return jsonError("This page is too large to preview.", 413);

    return json(metadata(html, parsed.url), 200, {
      "Cache-Control": "public, max-age=0, s-maxage=3600",
      "X-Content-Type-Options": "nosniff",
    });
  } catch {
    return jsonError("This site could not be previewed.", 422);
  }
}
