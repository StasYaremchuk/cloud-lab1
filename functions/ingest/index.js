const functions = require("@google-cloud/functions-framework");
const { PubSub } = require("@google-cloud/pubsub");

const pubsub = new PubSub();
const topic = pubsub.topic(process.env.TOPIC_NAME);

const SENSOR_TYPES = ["temperature", "humidity", "light"];
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function validate(b) {
  if (!b || typeof b !== "object") return "body must be JSON object";
  if (typeof b.sensor_id !== "string" || b.sensor_id === "") return "sensor_id must be non-empty string";
  if (!SENSOR_TYPES.includes(b.sensor_type)) return "sensor_type must be one of: " + SENSOR_TYPES.join(", ");
  if (typeof b.value !== "number" || !isFinite(b.value)) return "value must be number";
  if (typeof b.unit !== "string" || b.unit === "") return "unit must be non-empty string";
  if (!b.location || typeof b.location !== "object") return "location must be object with lat and lon";
  if (typeof b.location.lat !== "number" || b.location.lat < -90 || b.location.lat > 90) return "location.lat must be number from -90 to 90";
  if (typeof b.location.lon !== "number" || b.location.lon < -180 || b.location.lon > 180) return "location.lon must be number from -180 to 180";
  if (typeof b.measured_at !== "string" || !ISO_UTC.test(b.measured_at) || isNaN(Date.parse(b.measured_at))) {
    return "measured_at must be ISO 8601 time in UTC, like 2026-12-18T10:00:00Z";
  }
  return null;
}

functions.http("ingest", async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Only POST is allowed" });
  }
  if (req.get("x-api-key") !== process.env.API_KEY) {
    return res.status(401).json({ error: "Invalid API key" });
  }

  const error = validate(req.body);
  if (error) {
    return res.status(400).json({ error: error });
  }

  const b = req.body;
  const message = {
    sensor_id: b.sensor_id,
    sensor_type: b.sensor_type,
    value: b.value,
    unit: b.unit,
    location: { lat: b.location.lat, lon: b.location.lon },
    measured_at: b.measured_at,
  };

  try {
    const messageId = await topic.publishMessage({
      json: message,
      attributes: { sensor_type: message.sensor_type },
    });
    res.status(202).json({ messageId: messageId });
  } catch (err) {
    console.error("Publish error:", err.message);
    res.status(500).json({ error: "Could not put message to queue" });
  }
});