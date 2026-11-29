const REQUEST_HEADERS = ["cookie", "content-type", "accept", "origin"];
const RESPONSE_HEADERS_DROP = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "server",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "x-powered-by",
]);

export const onRequest = async ({ request, env }) => {
  const configuredOrigin = String(env.API_ORIGIN || "");
  let origin = "";
  try {
    origin = configuredOrigin.startsWith("https://") ? new URL(configuredOrigin).origin : "";
  } catch {
    origin = "";
  }
  if (!origin) {
    return new Response("API_ORIGIN is not configured", {
      status: 500,
      headers: { "content-type": "text/plain" },
    });
  }

  const url = new URL(request.url);
  const target = new URL(`${url.pathname}${url.search}`, origin);
  if (target.origin !== origin) {
    return new Response("Invalid API path", {
      status: 400,
      headers: { "content-type": "text/plain" },
    });
  }
  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) {
      headers.set(name, value);
    }
  }

  const proxyToken = String(env.RIPPLE_PROXY_TOKEN || "");
  const visitorIp = request.headers.get("cf-connecting-ip");
  if (proxyToken && visitorIp) {
    headers.set("x-ripple-visitor-ip", visitorIp);
    headers.set("x-ripple-proxy-token", proxyToken);
  }

  const response = await fetch(target, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "manual",
  });

  const responseHeaders = new Headers();
  for (const [name, value] of response.headers) {
    if (!RESPONSE_HEADERS_DROP.has(name.toLowerCase())) {
      responseHeaders.append(name, value);
    }
  }

  const location = responseHeaders.get("location");
  if (location) {
    let allowed = false;
    try {
      const resolved = new URL(location, request.url);
      allowed = (resolved.protocol === "https:" || resolved.protocol === "http:")
        && (resolved.origin === new URL(request.url).origin || resolved.origin === origin);
    } catch {
      allowed = false;
    }
    if (!allowed) {
      responseHeaders.delete("location");
    }
  }

  const body = response.status === 204 || response.status === 304 ? null : response.body;
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
};
