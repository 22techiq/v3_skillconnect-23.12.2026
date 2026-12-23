// Vercel catch-all API gateway. Handles /api/register and /api/projects/list, etc.
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL;
const GATEWAY_SECRET = process.env.GATEWAY_SECRET;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";

function send(res, status, payload) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.status(status).json(payload);
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-IntaSend-Signature");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();

  // Resolve the route from Vercel's catch-all parameter OR the actual URL.
  // Some deployment/build configurations do not populate req.query.path.
  const queryPath = req.query && req.query.path;
  const urlPath = String(req.url || "").split("?")[0];
  const apiIndex = urlPath.indexOf("/api/");
  const pathFromUrl = apiIndex >= 0 ? urlPath.slice(apiIndex + 5) : "";
  const rawParts = queryPath || pathFromUrl;
  const action = (Array.isArray(rawParts) ? rawParts : String(rawParts || "").split("/"))
    .filter(Boolean).join("/").replace(/[^a-zA-Z0-9_/-]/g, "");
  if (!action) return send(res, 404, { error: "Missing API action." });

  // Safe public diagnostic: confirms Vercel can reach the Apps Script Web App
  // and that its spreadsheet connection is available, without revealing secrets.
  if (req.method === "GET" && action === "health") {
    if (!APPS_SCRIPT_URL) return send(res, 503, { status: "error", stage: "vercel", error: "APPS_SCRIPT_URL is missing." });
    try {
      const check = await fetch(APPS_SCRIPT_URL, { method: "GET" });
      const raw = await check.text();
      let data;
      try { data = JSON.parse(raw); }
      catch (_) { return send(res, 502, { status: "error", stage: "apps_script_response", upstream_status: check.status, content_type: check.headers.get("content-type") || "unknown", error: "Apps Script returned non-JSON. Check the deployed /exec URL and Web App access." }); }
      if (!check.ok || data.status !== "online" || data.database !== "connected") {
        return send(res, 502, { status: "error", stage: "apps_script_database", upstream_status: check.status, diagnostic: data });
      }
      return send(res, 200, { status: "ok", vercel: "online", apps_script: "online", database: "connected", version: data.version || "unknown" });
    } catch (_) {
      return send(res, 502, { status: "error", stage: "apps_script_connection", error: "Vercel cannot reach Apps Script. Check APPS_SCRIPT_URL and Web App deployment access." });
    }
  }

  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (!APPS_SCRIPT_URL || !GATEWAY_SECRET) {
    return send(res, 503, { error: "API gateway is not configured. Set APPS_SCRIPT_URL and GATEWAY_SECRET in Vercel." });
  }

  let payload = req.body || {};
  if (typeof payload === "string") {
    try { payload = JSON.parse(payload); }
    catch (_) { return send(res, 400, { error: "Request body must be valid JSON." }); }
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return send(res, 400, { error: "Request body must be a JSON object." });
  }

  try {
    const upstream = await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        payload,
        token: (req.headers.authorization || "").replace(/^Bearer\s+/i, ""),
        gateway_secret: GATEWAY_SECRET
      })
    });
    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); }
    catch (_) {
      return send(res, 502, {
        error: "Apps Script returned a non-JSON response. Check that APPS_SCRIPT_URL is the deployed /exec URL and that the Web App is accessible to the gateway.",
        upstream_status: upstream.status,
        upstream_content_type: upstream.headers.get("content-type") || "unknown"
      });
    }
    if (!upstream.ok) return send(res, 502, { error: data.error || "Apps Script request failed.", upstream_status: upstream.status });
    if (data && data.error) return send(res, 400, data);
    return send(res, 200, data);
  } catch (err) {
    return send(res, 502, { error: "Could not reach Apps Script. Verify the deployed Web App URL and deployment access settings." });
  }
};
