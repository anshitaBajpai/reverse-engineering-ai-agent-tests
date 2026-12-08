import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectDir = path.dirname(fileURLToPath(import.meta.url));

// The app under test: the folder next to this project, unless APP_DIR says otherwise.
const appDir = path.resolve(projectDir, process.env.APP_DIR || "../reverse_engineering_ai_agent");

export const frontendDir = path.join(appDir, "frontend");

if (!fs.existsSync(path.join(frontendDir, "package.json"))) {
  throw new Error(`App not found at ${appDir}. Set APP_DIR to the app's main folder.`);
}
