const functions = require("@google-cloud/functions-framework");
const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

functions.http("history", async (req, res) => {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Only GET is allowed" });
  }
  if (req.get("x-api-key") !== process.env.API_KEY) {
    return res.status(401).json({ error: "Invalid API key" });
  }

  const match = req.path.match(/^\/sensors\/([^/]+)\/history\/?$/);
  if (!match) {
    return res.status(404).json({ error: "Use GET /sensors/{sensor_id}/history" });
  }
  const sensorId = decodeURIComponent(match[1]);

  const from = req.query.from || "1970-01-01T00:00:00Z";
  const to = req.query.to || "9999-12-31T23:59:59Z";
  if (isNaN(Date.parse(from)) || isNaN(Date.parse(to))) {
    return res.status(400).json({ error: "from and to must be ISO 8601 time, like 2026-12-18T10:00:00Z" });
  }

  let limit = 100;
  if (req.query.limit !== undefined) {
    limit = parseInt(req.query.limit);
    if (isNaN(limit) || limit < 1 || limit > 1000) {
      return res.status(400).json({ error: "limit must be number from 1 to 1000" });
    }
  }

  try {
    const result = await pool.query(
      `SELECT sensor_id, sensor_type, value, unit, lat, lon, measured_at, delta, is_anomaly, note
       FROM measurements
       WHERE sensor_id = $1 AND measured_at >= $2 AND measured_at <= $3
       ORDER BY measured_at DESC
       LIMIT $4`,
      [sensorId, from, to, limit]
    );

    const data = [];
    for (const row of result.rows) {
      data.push({
        sensor_id: row.sensor_id,
        sensor_type: row.sensor_type,
        value: row.value,
        unit: row.unit,
        location: { lat: row.lat, lon: row.lon },
        measured_at: row.measured_at,
        delta: row.delta,
        is_anomaly: row.is_anomaly,
        note: row.note,
      });
    }
    console.log(`History ${sensorId}: ${data.length} rows`);
    res.json(data);
  } catch (err) {
    if (err.code === "42P01") {
      return res.json([]);
    }
    console.error("Database error:", err.message);
    res.status(500).json({ error: "Database error" });
  }
});