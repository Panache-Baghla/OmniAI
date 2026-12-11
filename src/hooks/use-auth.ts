import { useEffect, useState } from "react";

export type LocalUser = {
  id: string;
  email: string;
  name: string;
};

const SESSION_KEY = "omniai_local_session";
const USERS_KEY = "omniai_local_users";
const AUTH_EVENT = "omniai-auth-change";

type StoredAccount = LocalUser & { password: string };

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function notifyAuthChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_EVENT));
  }
}

export function signUpLocal(email: string, password: string, name?: string): LocalUser {
  const normalized = email.trim().toLowerCase();
  const accounts = readJson<StoredAccount[]>(USERS_KEY, []);
  if (accounts.some((a) => a.email === normalized)) {
    throw new Error("An account with this email already exists.");
  }
  const user: LocalUser = {
    id: crypto.randomUUID(),
    email: normalized,
    name: name?.trim() || normalized.split("@")[0] || "User",
  };
  window.localStorage.setItem(USERS_KEY, JSON.stringify([...accounts, { ...user, password }]));
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  notifyAuthChange();
  return user;
}

export function signInLocal(email: string, password: string): LocalUser {
  const normalized = email.trim().toLowerCase();
  const accounts = readJson<StoredAccount[]>(USERS_KEY, []);
  const found = accounts.find((a) => a.email === normalized);
  if (found) {
    if (found.password !== password) {
      throw new Error("Invalid email or password.");
    }
    const user: LocalUser = { id: found.id, email: found.email, name: found.name };
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    notifyAuthChange();
    return user;
  }
  // Allow first-time local sign-in without prior registration for convenience
  return signUpLocal(normalized, password);
}

export function signOutLocal() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
  notifyAuthChange();
}

export function useAuth() {
  const [user, setUser] = useState<LocalUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const sync = () => {
      setUser(readJson<LocalUser | null>(SESSION_KEY, null));
      setLoading(false);
    };
    sync();
    window.addEventListener(AUTH_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AUTH_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return { user, loading };
}
