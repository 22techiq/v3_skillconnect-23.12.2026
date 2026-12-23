// IntaSend collection_event receiver. Apps Script validates the configured webhook challenge.
module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const url = process.env.APPS_SCRIPT_URL;
  const secret = process.env.GATEWAY_SECRET;
  if (!url || !secret) return res.status(503).json({ error: "Webhook is not configured" });
  let event = req.body || {};
  if (typeof event === "string") {
    try { event = JSON.parse(event); }
    catch (_) { return res.status(400).json({ error: "Webhook body must be JSON" }); }
  }
  try {
    const upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "payments/webhook", payload: event, gateway_secret: secret })
    });
    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); }
    catch (_) { return res.status(502).json({ error: "Apps Script returned a non-JSON webhook response" }); }
    if (!upstream.ok || data.error) return res.status(400).json({ error: data.error || "Webhook processing failed" });
    return res.status(200).json(data);
  } catch (_) {
    return res.status(502).json({ error: "Could not reach Apps Script webhook handler" });
  }
};
