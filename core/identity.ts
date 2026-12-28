import { createHash } from "node:crypto";
import type { Patch } from "./model.ts";
export const digest = (patch: Patch) =>
  createHash("sha256")
    .update(JSON.stringify(["C-137", Object.entries(patch).sort()]))
    .digest("hex");
