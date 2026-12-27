"use client";

import Link from "next/link";
import type { CSSProperties } from "react";

const wrap: CSSProperties = {
  minHeight: "100dvh",
  display: "grid",
  placeItems: "center",
  padding: 16,
  background: "var(--bg)",
  color: "var(--ink)",
  fontFamily: "var(--font-sans)",
};

const card: CSSProperties = {
  maxWidth: 420,
  width: "100%",
  textAlign: "center",
};

const heading: CSSProperties = {
  margin: "0 0 8px",
  fontSize: 22,
  fontWeight: 600,
  color: "var(--ink)",
};

const text: CSSProperties = {
  margin: "0 0 20px",
  fontSize: 15,
  lineHeight: 1.5,
  color: "var(--ink-2)",
};

const row: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 12,
  justifyContent: "center",
};

const primary: CSSProperties = {
  display: "inline-block",
  padding: "8px 14px",
  borderRadius: 6,
  border: "1px solid var(--accent)",
  background: "var(--accent)",
  color: "var(--on-accent)",
  fontFamily: "inherit",
  fontSize: 14,
  fontWeight: 500,
  cursor: "pointer",
};

const secondary: CSSProperties = {
  display: "inline-block",
  padding: "8px 14px",
  borderRadius: 6,
  border: "1px solid var(--line)",
  color: "var(--ink)",
  textDecoration: "none",
  fontSize: 14,
  fontWeight: 500,
};

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main style={wrap}>
      <div style={card}>
        <h1 style={heading}>Something went wrong</h1>
        <p style={text}>
          The bench hit an unexpected error. Try again, or reload the page.
        </p>
        <div style={row}>
          <button type="button" onClick={() => reset()} style={primary}>
            Try again
          </button>
          <Link href="/" style={secondary}>
            Reload
          </Link>
        </div>
      </div>
    </main>
  );
}
