import { startServer } from "./index.js";

const port = process.env.PORT ?? "4317";
const published = process.env.KTETHER_PUBLISHED_DIR ?? "/data/published";
const deploymentHosts = process.env.VERCEL === "1"
  ? [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
  : [];
const additionalHosts = [...(process.env.KTETHER_ALLOWED_HOSTS ?? "").split(","), ...deploymentHosts]
  .map((host) => (host ?? "").trim().toLowerCase())
  .filter(Boolean);

if (import.meta.main) {
  process.exitCode = await startServer(["--port", port, "--published", published], {
    host: "0.0.0.0",
    additionalHosts,
  });
}
