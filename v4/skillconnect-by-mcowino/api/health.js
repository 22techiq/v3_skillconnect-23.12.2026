// Dedicated health endpoint: GET /api/health
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") return res.status(405).json({ status: "error", stage: "method", error: "Use GET for this endpoint." });
  const url = process.env.APPS_SCRIPT_URL;
  if (!url) return res.status(503).json({ status: "error", stage: "vercel", error: "APPS_SCRIPT_URL is missing from Vercel environment variables." });
  try {
    const upstream = await fetch(url, { method: "GET", redirect: "follow" });
    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); }
    catch (_) { return res.status(502).json({ status: "error", stage: "apps_script_response", upstream_status: upstream.status, content_type: upstream.headers.get("content-type") || "unknown", error: "Apps Script returned non-JSON. Confirm APPS_SCRIPT_URL is the deployed Web App /exec URL and access is set to Anyone." }); }
    if (!upstream.ok || data.status !== "online" || data.database !== "connected") {
      return res.status(502).json({ status: "error", stage: "apps_script_database", upstream_status: upstream.status, diagnostic: data });
    }
    return res.status(200).json({ status: "ok", vercel: "online", apps_script: "online", database: "connected", version: data.version || "unknown" });
  } catch (err) {
    return res.status(502).json({ status: "error", stage: "apps_script_connection", error: "Vercel could not reach Apps Script. Verify APPS_SCRIPT_URL and deployment access." });
  }
};
