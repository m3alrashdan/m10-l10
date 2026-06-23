import { useRouter } from "next/router";
import { FormEvent, useState } from "react";

import { API_URL, TOKEN_KEY } from "../lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // localStorage is touched only inside this submit handler — never in
  // component-body code — so it does not run during the SSR build.
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (res.status === 401) {
        setError("Incorrect username or password.");
        return;
      }
      if (!res.ok) {
        setError(`Login failed (status ${res.status}). Please try again.`);
        return;
      }

      const data = await res.json();
      if (!data?.access_token) {
        setError("Login succeeded but no token was returned.");
        return;
      }
      localStorage.setItem(TOKEN_KEY, data.access_token);
      router.push("/extract");
    } catch {
      setError("Could not reach the backend. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <h1>Sign in</h1>
      <p>Use the dev fixture credentials (<code>admin</code> / <code>admin</code>).</p>
      <form onSubmit={onSubmit}>
        <label htmlFor="username">Username</label>
        <input
          id="username"
          name="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
        />
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
        <button type="submit" disabled={loading || !username || !password}>
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>
      {error && <p className="error">{error}</p>}
    </main>
  );
}
