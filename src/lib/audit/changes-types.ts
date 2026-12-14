// Types shared by the change log (server) and its display (server and client)

export type EntityType = "order" | "task" | "project" | "meeting" | "member" | "expense" | "broadcast" | "budget";
export interface FieldChange { field: string; from: string; to: string }
