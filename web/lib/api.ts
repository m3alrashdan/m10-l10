// Auth-aware fetch wrapper (Stretch Tue).
//
// Attaches the stored JWT as `Authorization: Bearer <token>` on every
// request. The `typeof window !== "undefined"` guard keeps localStorage
// access out of the server render: Next.js pre-renders pages during
// `npm run build`, where `localStorage` does not exist and a bare
// reference throws `ReferenceError` and fails the build.

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export const TOKEN_KEY = "access_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export async function authFetch(
  url: string,
  init: RequestInit = {}
): Promise<Response> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(url, { ...init, headers });
}
