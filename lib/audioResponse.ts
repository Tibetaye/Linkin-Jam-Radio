import "server-only";

export function audioResponse(data: Uint8Array, mime: string, cache = "private, max-age=0, must-revalidate") {
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": mime, "Content-Length": String(data.byteLength), "Cache-Control": cache },
  });
}

export const unauthorized = () => new Response("Sign in first", { status: 401 });
