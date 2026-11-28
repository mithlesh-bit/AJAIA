"use client";

/** Last-resort boundary (errors in the root layout itself). Must render its own <html>. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f6f5f2", color: "#17161c" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          <div>
            <h1 style={{ fontSize: 28, margin: "0 0 8px" }}>Something went wrong</h1>
            <p style={{ color: "#6e6b78", margin: "0 0 24px" }}>Please try again. Your saved work is safe.</p>
            <button
              onClick={reset}
              style={{ background: "#5b4fe9", color: "#fff", border: 0, borderRadius: 12, padding: "10px 18px", fontWeight: 600, cursor: "pointer" }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
