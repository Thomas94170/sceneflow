export interface ClientSession {
  userId?: string;
  email?: string;
  workspaceId?: string;
  workspaceName?: string;
}

const SESSION_KEY = "sceneflow_session";

export function readClientSession(): ClientSession {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as ClientSession) : {};
  } catch {
    return {};
  }
}

export function saveClientSession(patch: Partial<ClientSession>): ClientSession {
  const next = { ...readClientSession(), ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors in restricted environments.
    }
  }
  return next;
}
