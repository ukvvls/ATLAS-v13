const ALLOWED_HOSTS = new Set([
  "elearnningcontent.blob.core.windows.net"
]);
const MAX_BYTES = 180 * 1024 * 1024;

function cors(origin, env) {
  const allowed = (env.ALLOWED_ORIGIN || "").trim();
  const ok = allowed && origin === allowed;
  return {
    "Access-Control-Allow-Origin": ok ? origin : "null",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin, env);
    if (request.method === "OPTIONS") return new Response(null, {status:204, headers});
    if (request.method !== "GET") return new Response("Method not allowed",{status:405,headers});
    if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) return new Response("Origin not allowed",{status:403,headers});
    if (url.pathname !== "/api/pdf") return new Response("Not found",{status:404,headers});
    let target;
    try { target = new URL(url.searchParams.get("url") || ""); } catch { return new Response("Invalid URL",{status:400,headers}); }
    if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname.toLowerCase()) || !/\.pdf(?:$|[?#])/i.test(target.pathname + target.search)) {
      return new Response("Only approved official PDF hosts are allowed",{status:403,headers});
    }
    const upstream = await fetch(target.toString(), {headers:{"Accept":"application/pdf"}, redirect:"follow"});
    if (!upstream.ok) return new Response(`Upstream returned ${upstream.status}`,{status:upstream.status,headers});
    const finalUrl = new URL(upstream.url);
    if (finalUrl.protocol !== "https:" || !ALLOWED_HOSTS.has(finalUrl.hostname.toLowerCase())) return new Response("Redirect host rejected",{status:403,headers});
    const length = Number(upstream.headers.get("content-length") || 0);
    if (length > MAX_BYTES) return new Response("PDF too large",{status:413,headers});
    const contentType = upstream.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("pdf") && !/\.pdf(?:$|[?#])/i.test(finalUrl.pathname+finalUrl.search)) return new Response("Upstream is not a PDF",{status:415,headers});
    const outHeaders = new Headers(headers);
    outHeaders.set("Content-Type","application/pdf");
    outHeaders.set("Cache-Control","public, max-age=300");
    outHeaders.set("X-Content-Type-Options","nosniff");
    if (length) outHeaders.set("Content-Length", String(length));
    return new Response(upstream.body,{status:200,headers:outHeaders});
  }
};
