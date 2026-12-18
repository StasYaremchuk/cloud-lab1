const INGEST_URL = process.env.INGEST_URL || "http://localhost:8080/ingest";
const API_KEY = process.env.API_KEY || "";
const DURATION_SEC = parseInt(process.env.DURATION_SEC || "0");
const LOG_EVERY_SEC = parseInt(process.env.LOG_EVERY_SEC || "5");

function getInterval(name, def) {
  let ms = parseInt(process.env[name] || def);
  if (isNaN(ms) || ms < 20) ms = 20;
  if (ms > 100) ms = 100;
  return ms;
}

const sensors = [
  {
    id: "temp-01",
    type: "temperature",
    unit: "C",
    location: { lat: 49.8397, lon: 24.0297 },
    interval: getInterval("TEMP_INTERVAL_MS", "50"),
    value: 22,
    min: -10,
    max: 40,
    step: 0.3,
  },
  {
    id: "hum-01",
    type: "humidity",
    unit: "%",
    location: { lat: 49.8352, lon: 24.0144 },
    interval: getInterval("HUM_INTERVAL_MS", "70"),
    value: 50,
    min: 0,
    max: 100,
    step: 1,
  },
  {
    id: "light-01",
    type: "light",
    unit: "lux",
    location: { lat: 49.8419, lon: 24.0315 },
    interval: getInterval("LIGHT_INTERVAL_MS", "100"),
    value: 400,
    min: 0,
    max: 1000,
    step: 25,
  },
];

let sent = 0;
let errors = 0;

function nextValue(s) {
  s.value = s.value + (Math.random() * 2 - 1) * s.step;
  if (s.value < s.min) s.value = s.min;
  if (s.value > s.max) s.value = s.max;
  return Math.round(s.value * 100) / 100;
}

async function sendMeasurement(s) {
  const body = {
    sensor_id: s.id,
    sensor_type: s.type,
    value: nextValue(s),
    unit: s.unit,
    location: s.location,
    measured_at: new Date().toISOString(),
  };

  try {
    const res = await fetch(INGEST_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
      body: JSON.stringify(body),
    });
    if (res.status === 202) {
      sent++;
    } else {
      errors++;
      console.log(`[${s.id}] error ${res.status}: ${await res.text()}`);
    }
  } catch (err) {
    errors++;
    console.log(`[${s.id}] network error: ${err.message}`);
  }
}

console.log(`Sending to ${INGEST_URL}`);
const timers = [];
for (const s of sensors) {
  console.log(`Sensor ${s.id} (${s.type}) every ${s.interval} ms`);
  timers.push(setInterval(() => sendMeasurement(s), s.interval));
}

const logTimer = setInterval(() => {
  console.log(`sent: ${sent}, errors: ${errors}`);
}, LOG_EVERY_SEC * 1000);

function stop() {
  for (const t of timers) clearInterval(t);
  clearInterval(logTimer);
  setTimeout(() => {
    console.log(`Stopped. Total sent: ${sent}, errors: ${errors}`);
    process.exit(0);
  }, 1000);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
if (DURATION_SEC > 0) setTimeout(stop, DURATION_SEC * 1000);