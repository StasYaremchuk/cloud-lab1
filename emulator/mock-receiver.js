const http = require("http");
const crypto = require("crypto");

const PORT = process.env.PORT || 8080;
const API_KEY = process.env.API_KEY || "";
let count = 0;

const server = http.createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/ingest") {
    res.writeHead(404);
    return res.end();
  }
  if (req.headers["x-api-key"] !== API_KEY) {
    res.writeHead(401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "Invalid API key" }));
  }

  let data = "";
  req.on("data", (chunk) => (data += chunk));
  req.on("end", () => {
    try {
      const msg = JSON.parse(data);
      count++;
      if (count % 100 === 0) console.log(`received ${count}, last:`, msg);
      res.writeHead(202, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ messageId: crypto.randomUUID() }));
    } catch (err) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid JSON" }));
    }
  });
});

server.listen(PORT, () => console.log(`Mock receiver on port ${PORT}`));