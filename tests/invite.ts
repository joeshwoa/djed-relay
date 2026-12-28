import { readFileSync } from "node:fs";
export const origin = "https://srv2177286.hstgr.cloud";
export function invitation(path: string) {
  const u = new URL(readFileSync(path, "utf8").trim());
  if (u.origin !== origin || !/^#invite=[a-f0-9]{64}$/.test(u.hash))
    throw Error("Unexpected invitation format");
  return u;
}
export async function cookie(path: string) {
  const result = await fetch(origin + "/session", {
    method: "POST",
    redirect: "error",
    headers: { "X-Relay-Invite": invitation(path).hash.slice(8) },
  });
  const value = result.headers.get("set-cookie")?.split(";")[0];
  if (!result.ok || !value) throw Error("Private access failed");
  return value;
}
