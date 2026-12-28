import app from "./app.js";
import { logger } from "./lib/logger.js";

const portArg = process.argv.find((arg) => arg.startsWith("--port="))?.slice(7);
const rawPort = process.env["PORT"] ?? portArg ?? "3000";
const port = Number(rawPort);
if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, "0.0.0.0", () => {
  console.log(`Server running on http://0.0.0.0:${port}`);
});
