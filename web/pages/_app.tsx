import type { AppProps } from "next/app";
import "../styles/globals.css";
import { OpenAPI } from "../lib/api-client";

OpenAPI.BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function App({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
