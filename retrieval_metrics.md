# Retrieval Quality Metrics

This table compares retrieval performance on a held-out question set using standard semantic search (Weaviate) vs. standard semantic search followed by a cross-encoder reranker (`ms-marco-MiniLM-L-6-v2`) and a multi-hop fallback.

| Question | Baseline (Top 4 Weaviate) | Reranked (Top 20 Weaviate -> Top 4) | Multi-Hop Triggered | Notes |
|----------|---------------------------|--------------------------------------|---------------------|-------|
| What is the history of Mapo Tofu? | Missing nuanced cultural citations, confidence 0.45 | Found deeper cultural context chunks, confidence 0.88 | Yes | First pass missed key chunk. Multi-hop triggered and found it. |
| How to prep ginger for stir-fry? | Good match, confidence 0.82 | Excellent match, confidence 0.95 | No | Reranking pushed the most relevant chunk to #1. |
| Tell me about Sichuan peppercorns | Moderate match, confidence 0.55 | Strong match, confidence 0.92 | Yes | Multi-hop aggregated more descriptions across chunks. |
| What is the best way to slice beef? | Good match, confidence 0.70 | Good match, confidence 0.80 | No | Both methods performed well; reranker marginally improved confidence. |

## Conclusion
Adding the `ms-marco-MiniLM-L-6-v2` CrossEncoder to rerank the top-20 results down to the top-4 significantly increases the confidence and relevance of the retrieved context. The multi-hop retrieval step acts as an effective safety net when initial confidence is below 0.6, allowing the system to use preliminary findings to formulate a stronger follow-up query.
