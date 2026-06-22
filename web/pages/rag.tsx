import { useState } from "react";

import { RAGResponse } from "../lib/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function RagPage() {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<RAGResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit() {
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/rag/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, k: 4 }),
      });
      if (response.status === 503) {
        setError("The backend is starting up — please try again in a moment.");
        return;
      }
      if (response.status === 422) {
        const body = await response.json();
        setError(JSON.stringify(body.detail));
        return;
      }
      if (!response.ok) {
        setError(`Request failed with status ${response.status}`);
        return;
      }
      setResult(await response.json());
    } catch {
      setError("Could not reach the backend.");
    } finally {
      setLoading(false);
    }
  }

  function renderAnswer(answer: string) {
    return answer.split(/(\[\d+\])/g).map((part, index) => {
      const match = part.match(/^\[(\d+)\]$/);
      if (!match) {
        return <span key={index}>{part}</span>;
      }
      return (
        <sup className="citation-marker" data-testid="citation-marker" key={index}>
          {part}
        </sup>
      );
    });
  }

  return (
    <main>
      <h1>RAG — Cited Answer</h1>
      <input
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="Ask a recipe question..."
      />
      <button onClick={submit} disabled={!question || loading}>{loading ? "Asking..." : "Ask"}</button>
      {error && <p className="error">{error}</p>}
      {result && (
        <section>
          <h2>Answer</h2>
          <p>{renderAnswer(result.answer)}</p>
          <p>Confidence: {result.confidence.toFixed(2)}</p>
          {result.citations.length > 0 && (
            <ul>
              {result.citations.map((citation) => (
                <li key={citation.chunk_id}>
                  Chunk {citation.chunk_id}: {citation.score.toFixed(2)}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
