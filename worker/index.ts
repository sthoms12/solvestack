interface Env {
  ASSETS: Fetcher;
  ANALYTICS?: Fetcher;
  ANALYTICS_ORIGIN?: string;
}

const ANALYTICS_GET_PATHS = new Set(["/s.js", "/replay.js"]);
const ANALYTICS_POST_PATHS = new Set(["/e", "/f", "/r"]);

async function proxyAnalytics(
  request: Request,
  env: Env,
  url: URL,
): Promise<Response> {
  const upstreamPath = url.pathname.slice("/_a".length);
  const method = request.method.toUpperCase();
  const allowed =
    ((method === "GET" || method === "HEAD") &&
      ANALYTICS_GET_PATHS.has(upstreamPath)) ||
    ((method === "POST" || method === "OPTIONS") &&
      ANALYTICS_POST_PATHS.has(upstreamPath));
  if (!allowed) return new Response("Not found", { status: 404 });

  const forwardHeaders = new Headers(request.headers);
  forwardHeaders.delete("host");
  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp && !forwardHeaders.has("x-forwarded-for")) {
    forwardHeaders.set("x-forwarded-for", clientIp);
  }

  const init: RequestInit & { duplex?: "half" } = {
    method,
    headers: forwardHeaders,
    redirect: "manual",
  };
  if (method !== "GET" && method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }

  let upstreamResponse: Response;
  if (env.ANALYTICS) {
    const upstreamUrl = new URL(
      `${upstreamPath}${url.search}`,
      "https://analytics.internal",
    );
    upstreamResponse = await env.ANALYTICS.fetch(
      new Request(upstreamUrl.toString(), init),
    );
  } else if (env.ANALYTICS_ORIGIN) {
    const origin = env.ANALYTICS_ORIGIN.replace(/\/+$/, "");
    const upstreamUrl = new URL(`${upstreamPath}${url.search}`, `${origin}/`);
    upstreamResponse = await fetch(upstreamUrl.toString(), init);
  } else {
    return new Response("Analytics proxy unavailable", {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const headers = new Headers(upstreamResponse.headers);
  headers.delete("access-control-allow-origin");
  headers.delete("set-cookie");
  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers,
  });
}

// Routes that serve Markdown mirrors: homepage + template pages.
// The mirrors are generated at build by scripts/generate-md-mirrors.mjs
// from the same HTML copy, so agents get the same content in Markdown.
const markdownRoutes = new Set([
  "/",
  "/incident-report-template/",
  "/incident-response-plan-template/",
  "/5-whys-template/",
  "/fishbone-diagram-template/",
  "/root-cause-analysis-tools/",
  "/corrective-action-plan-template/",
  "/rca-template/",
  "/vpn-outage-template/",
  "/sign-in-failure-template/",
  "/expired-certificate-template/",
  "/dns-failure-template/",
  "/disk-full-template/",
  "/email-delivery-template/",
  "/use-your-data/",
  "/onenote-vs-solvestack/",
  "/agent-adapter/",
  "/templates/",
  "/postmortem-template/",
  "/network-outage-template/",
  "/backup-restore-failure-template/",
  "/what-is-an-incident/",
  "/incident-severity-levels/",
  "/severity-vs-priority/",
  "/what-is-a-postmortem/",
  "/privacy/",
  "/terms/",
]);

function appendVary(headers: Headers, value: string) {
  const values = new Set(
    (headers.get("Vary") || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
  values.add(value);
  headers.set("Vary", [...values].join(", "));
}

function withDiscoveryHeaders(response: Response, canonicalUrl: string) {
  const headers = new Headers(response.headers);
  appendVary(headers, "Accept");
  headers.set(
    "Link",
    `<${canonicalUrl}>; rel="alternate"; type="text/markdown"`,
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/_a/")) {
      return proxyAnalytics(request, env, url);
    }
    if (url.pathname === "/key.php") {
      const notFound = await env.ASSETS.fetch(new URL("/404", url));
      return new Response(notFound.body, {
        status: 404,
        headers: notFound.headers,
      });
    }

    const route = markdownRoutes.has(url.pathname) ? url.pathname : null;
    if (!route) return env.ASSETS.fetch(request);

    const canonicalUrl = new URL(route, url.origin).toString();
    const wantsMarkdown = (request.headers.get("Accept") || "")
      .toLowerCase()
      .includes("text/markdown");

    if (wantsMarkdown) {
      const markdownPath =
        route === "/" ? "/index.md" : `${route.replace(/\/$/, "")}.md`;
      const markdownResponse = await env.ASSETS.fetch(
        new Request(new URL(markdownPath, url.origin), request),
      );
      if (markdownResponse.status === 200) {
        const headers = new Headers(markdownResponse.headers);
        headers.set("Content-Type", "text/markdown; charset=utf-8");
        appendVary(headers, "Accept");
        headers.set(
          "Link",
          `<${canonicalUrl}>; rel="canonical", <${canonicalUrl}>; rel="alternate"; type="text/markdown"`,
        );
        return new Response(markdownResponse.body, { status: 200, headers });
      }
    }

    const htmlResponse = await env.ASSETS.fetch(request);
    if (htmlResponse.status !== 200) return htmlResponse;
    return withDiscoveryHeaders(htmlResponse, canonicalUrl);
  },
};
