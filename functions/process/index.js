const functions = require("@google-cloud/functions-framework");
const { Pool } = require("pg");

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });

const CREATE_TABLE = `
CREATE TABLE IF NOT EXISTS measurements (
  id           BIGSERIAL PRIMARY KEY,
  message_id   TEXT NOT NULL UNIQUE,
  sensor_id    TEXT NOT NULL,
  sensor_type  TEXT NOT NULL,
  value        DOUBLE PRECISION NOT NULL,
  unit         TEXT NOT NULL,
  lat          DOUBLE PRECISION NOT NULL,
  lon          DOUBLE PRECISION NOT NULL,
  measured_at  TIMESTAMPTZ NOT NULL,
  delta        DOUBLE PRECISION,
  is_anomaly   BOOLEAN NOT NULL DEFAULT false,
  note         TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_measurements_sensor_time
  ON measurements (sensor_id, measured_at DESC);
`;

let tableReady = null;

function ensureTable() {
  if (tableReady === null) {
    tableReady = pool.query(CREATE_TABLE).catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
}

async function processBySensorType(m) {
  if (m.sensor_type === "temperature") {
    if (m.value < -40 || m.value > 85) {
      return { delta: null, isAnomaly: true, note: "temperature out of sensor range (-40..85 C)" };
    }
    return { delta: null, isAnomaly: false, note: null };
  }

  if (m.sensor_type === "humidity") {
    if (m.value < 0 || m.value > 100) {
      throw new Error("humidity must be from 0 to 100 %, got " + m.value);
    }
    return { delta: null, isAnomaly: false, note: null };
  }

  if (m.sensor_type === "light") {
    const prev = await pool.query(
      "SELECT value FROM measurements WHERE sensor_id = $1 AND measured_at < $2 ORDER BY measured_at DESC LIMIT 1",
      [m.sensor_id, m.measured_at]
    );
    if (prev.rows.length === 0) {
      return { delta: null, isAnomaly: false, note: "first measurement" };
    }
    const delta = Math.round((m.value - prev.rows[0].value) * 100) / 100;
    if (Math.abs(delta) > 300) {
      return { delta: delta, isAnomaly: true, note: "sudden light change" };
    }
    return { delta: delta, isAnomaly: false, note: null };
  }

  throw new Error("unknown sensor_type: " + m.sensor_type);
}

functions.http("process", async (req, res) => {
  const msg = req.body && req.body.message;
  if (!msg || !msg.data) {
    console.error("Bad request: no Pub/Sub message");
    return res.status(400).send("No Pub/Sub message");
  }

  const messageId = msg.messageId;
  try {
    const m = JSON.parse(Buffer.from(msg.data, "base64").toString());
    await ensureTable();
    const result = await processBySensorType(m);

    const r = await pool.query(
      `INSERT INTO measurements
         (message_id, sensor_id, sensor_type, value, unit, lat, lon, measured_at, delta, is_anomaly, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (message_id) DO NOTHING`,
      [messageId, m.sensor_id, m.sensor_type, m.value, m.unit, m.location.lat, m.location.lon,
       m.measured_at, result.delta, result.isAnomaly, result.note]
    );

    if (r.rowCount === 0) {
      console.log(`Duplicate ${messageId}, skipped`);
    } else {
      let line = `Saved ${messageId}: ${m.sensor_id} ${m.value} ${m.unit}`;
      if (result.note) line += ` (${result.note})`;
      console.log(line);
    }
    res.status(204).send();
  } catch (err) {
    console.error(`Failed ${messageId}: ${err.message}`);
    res.status(500).send(err.message);
  }
});