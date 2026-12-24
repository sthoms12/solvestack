import { strict as assert } from "node:assert";
import { test } from "bun:test";
import worker from "../worker/index.ts";

const assets = {
  fetch: () => Promise.resolve(new Response("asset", { status: 200 })),
};

function binding(onFetch: (request: Request) => Promise<Response> | Response) {
  return {
    ASSETS: assets,
    ANALYTICS: { fetch: onFetch },
  };
}

test("GET /_a/s.js and /_a/replay.js forward to the analytics binding", async () => {
  const seen: string[] = [];
  const env = binding((request) => {
    seen.push(request.url);
    return new Response("script", {
      status: 200,
      headers: {
        "Content-Type": "text/javascript",
        "access-control-allow-origin": "*",
        "set-cookie": "sid=secret",
      },
    });
  });

  const script = await worker.fetch(
    new Request("https://solvestack-ai.app/_a/s.js"),
    env,
  );
  const replay = await worker.fetch(
    new Request("https://solvestack-ai.app/_a/replay.js"),
    env,
  );

  assert.equal(script.status, 200);
  assert.equal(await script.text(), "script");
  assert.equal(script.headers.get("access-control-allow-origin"), null);
  assert.equal(script.headers.get("set-cookie"), null);
  assert.equal(replay.status, 200);
  assert.deepEqual(seen, [
    "https://analytics.internal/s.js",
    "https://analytics.internal/replay.js",
  ]);
});

test("POST ingest paths keep the project payload and the query string", async () => {
  const seen: Array<{ url: string; method: string; body: string; forwardedFor: string | null }> = [];
  const env = binding(async (request) => {
    seen.push({
      url: request.url,
      method: request.method,
      body: await request.text(),
      forwardedFor: request.headers.get("x-forwarded-for"),
    });
    return new Response("ok", { status: 204 });
  });

  for (const path of ["/e", "/f"]) {
    const response = await worker.fetch(
      new Request(`https://solvestack-ai.app/_a${path}?project=solvestack`, {
        method: "POST",
        body: `{"project":"solvestack","path":"${path}"}`,
        headers: { "cf-connecting-ip": "203.0.113.8", "content-type": "text/plain" },
      }),
      env,
    );
    assert.equal(response.status, 204);
  }

  assert.deepEqual(
    seen.map((entry) => entry.url),
    [
      "https://analytics.internal/e?project=solvestack",
      "https://analytics.internal/f?project=solvestack",
    ],
  );
  assert.deepEqual(
    seen.map((entry) => entry.body),
    [
      '{"project":"solvestack","path":"/e"}',
      '{"project":"solvestack","path":"/f"}',
    ],
  );
  assert.deepEqual(
    seen.map((entry) => entry.forwardedFor),
    ["203.0.113.8", "203.0.113.8"],
  );
});

test("unknown /_a paths and methods never reach the binding", async () => {
  let called = false;
  const env = binding(() => {
    called = true;
    return new Response("nope");
  });

  const missing = await worker.fetch(
    new Request("https://solvestack-ai.app/_a/admin"),
    env,
  );
  const postedScript = await worker.fetch(
    new Request("https://solvestack-ai.app/_a/s.js", { method: "POST", body: "x" }),
    env,
  );
  const replayPost = await worker.fetch(
    new Request("https://solvestack-ai.app/_a/r?project=solvestack", {
      method: "POST",
      body: "{}",
    }),
    env,
  );
  const replayOptions = await worker.fetch(
    new Request("https://solvestack-ai.app/_a/r", { method: "OPTIONS" }),
    env,
  );

  assert.equal(missing.status, 404);
  assert.equal(postedScript.status, 404);
  assert.equal(replayPost.status, 404);
  assert.equal(replayOptions.status, 404);
  assert.equal(called, false);
});

test("missing binding and origin returns 503", async () => {
  const response = await worker.fetch(
    new Request("https://solvestack-ai.app/_a/s.js"),
    { ASSETS: assets },
  );
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(await response.text(), "Analytics proxy unavailable");
});

test("ANALYTICS_ORIGIN is used only when the binding is absent", async () => {
  const seen: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    seen.push(input instanceof Request ? input.url : String(input));
    return new Response("origin-script", { status: 200 });
  }) as typeof fetch;

  try {
    const response = await worker.fetch(
      new Request("https://solvestack-ai.app/_a/s.js"),
      { ASSETS: assets, ANALYTICS_ORIGIN: "https://analytics.example/" },
    );
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "origin-script");
    assert.deepEqual(seen, ["https://analytics.example/s.js"]);
  } finally {
    globalThis.fetch = original;
  }
});

test("pages outside /_a still come from assets", async () => {
  const response = await worker.fetch(
    new Request("https://solvestack-ai.app/assets/app.js"),
    { ASSETS: assets },
  );
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "asset");
});

test("wrangler declares the analytics binding and runs the worker for /_a", async () => {
  const wrangler = await Bun.file("wrangler.jsonc").text();
  assert.match(wrangler, /"binding": "ANALYTICS"/);
  assert.match(wrangler, /"service": "glass-portfolio"/);
  assert.match(wrangler, /"\/_a\/\*"/);
  assert.match(wrangler, /"workers_dev": false/);
  assert.match(wrangler, /"preview_urls": false/);
});
