export const seed = {
  language: "English",
  preferences: "Email",
  name: "Nora Hassan",
  shipping: "Cairo",
  phone: "010-0000",
  email: "nora@example.test",
  billing: "Cairo",
  login: "n@example.test",
  recovery: "010-0001",
  bank: "DEMO-42",
  identity: "ID-137",
};
export type Field = keyof typeof seed;
export type Patch = Partial<Record<Field, string>>;
export const fields = Object.keys(seed) as Field[];
export const weights = {
  language: 5,
  preferences: 10,
  name: 15,
  shipping: 25,
  phone: 30,
  email: 35,
  billing: 45,
  login: 65,
  recovery: 70,
  bank: 80,
  identity: 90,
};
export const modifiers = {
  multiple: 10,
  frequent: 15,
  unusual: 15,
  dispute: 20,
  fraud: 40,
};
export type Flags = {
  frequent: boolean;
  unusual: boolean;
  dispute: boolean;
  fraud: boolean;
  suspended: boolean;
};
export const profiles = {
  Modern: {
    dedup: true,
    lookup: true,
    versions: true,
    read: true,
    conditional: true,
  },
  Basic: {
    dedup: true,
    lookup: false,
    versions: true,
    read: true,
    conditional: true,
  },
  Legacy: {
    dedup: false,
    lookup: false,
    versions: false,
    read: true,
    conditional: false,
  },
};
export const rules = {
  suspended: "Block",
  fraud: "Floor 80",
  bank: "Floor 80",
  identity: "Floor 90",
  credentials: "Floor 95",
};
export const effects = [
  "Block",
  "Review",
  "Maximum",
  "Floor 80",
  "Floor 90",
  "Floor 95",
];
export const modes = [
  "Hybrid",
  "Strict",
  "Field only",
  "Content only",
  "Blind retry",
] as const;
export type Mode = (typeof modes)[number];
export const policy = {
  weights,
  modifiers,
  rules,
  order: Object.keys(rules) as (keyof typeof rules)[],
  fallback: false,
  mode: "Hybrid" as Mode,
  ttl: 1440,
  grace: 300,
  retries: 5,
  checks: 10,
  window: 900,
  backoff: 120,
};
export type Policy = typeof policy;
export const faults = [
  "Normal",
  "Timeout before",
  "Timeout after",
  "Delayed response",
  "Processing",
  "Unavailable",
  "Concurrent edit",
] as const;
export type Fault = (typeof faults)[number];
export const scenarios = [
  "Lost response",
  "Unrelated change",
  "Repeated intent",
  "Duplicate webhook",
  "Before commit",
  "Edited proposal",
  "Concurrent change",
  "Expired approval",
  "Risk escalation",
  "Delayed reply",
  "CRM unavailable",
  "Out of order",
  "Key conflict",
  "Pending operation",
  "Late conflict",
  "Grace expiry",
];
export const initial = () => ({
  data: { ...seed },
  version: 1,
  writes: [] as {
    key: string;
    hash: string;
    patch: Patch;
    at: number;
    version: number;
  }[],
  pending: [] as string[],
});
export type RecordState = ReturnType<typeof initial>;
export type Cap = typeof profiles.Modern;
export type RequestCRM = {
  space: string;
  op: "write" | "status" | "read" | "inspect" | "delete" | "external";
  cap: Cap;
  key?: string;
  hash?: string;
  patch?: Patch;
  expected?: Patch;
  version?: number;
  fault?: Fault;
  at: number;
};
export type Reply = { status: string; record?: RecordState };

export function viewToken(s: import("./engine.ts").State) {
  const action = s.actions.at(-1);
  return [
    s.space,
    s.revision,
    s.record.version,
    action?.key,
    s.drafts.length,
    s.events.length,
  ].join(":");
}
