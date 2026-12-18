"use client";
import { Card } from "@breedhub/ui";

/**
 * In-shell loading state. The route is dynamic (session + entitlements are read
 * per request), so a skeleton keeps navigation feeling instant instead of
 * flashing an empty page.
 */
export default function AppLoading() {
  return (
    <div>
      <div className="card shimmer" style={{ height: 28, width: 180, marginBottom: 16 }} />
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))" }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i} className="shimmer" style={{ height: 200 }} />
        ))}
      </div>
    </div>
  );
}
