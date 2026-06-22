import { useState } from "react";

import { DefaultService, KGResponse, ApiError } from "../lib/api-client";

export default function KgPage() {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<KGResponse | null>(null);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    setResult(null);
    try {
      const response = await DefaultService.kgQueryKgQueryPost({ question });
      setResult(response);
    } catch (err: any) {
      if (err instanceof ApiError) {
        if (err.status === 503) {
          setError("The backend is starting up — please try again in a moment.");
        } else if (err.status === 422) {
          setError(JSON.stringify(err.body?.detail || err.body));
        } else {
          setError(`Request failed with status ${err.status}`);
        }
      } else {
        setError("Could not reach the backend.");
      }
    }
  }

  const columns = result?.rows.length ? Object.keys(result.rows[0]) : [];

  return (
    <main>
      <h1>Knowledge Graph — Recipe Query</h1>
      <input
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="e.g. Find Sichuan recipes"
      />
      <button onClick={submit} disabled={!question}>Ask</button>
      {error && <p className="error">{error}</p>}
      {result && (
        <section>
          <h2>Cypher</h2>
          <pre>{result.cypher}</pre>
          <h2>Rows ({result.count})</h2>
          <table>
            <thead>
              <tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr>
            </thead>
            <tbody>
              {result.rows.map((row, index) => (
                <tr data-testid="kg-row" key={index}>
                  {columns.map((column) => <td key={column}>{String(row[column] ?? "")}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
