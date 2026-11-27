import { createVercelHandler } from "../src/vercel-server.mjs";

export default createVercelHandler("/api/app-proxy", { preservePath: true });
