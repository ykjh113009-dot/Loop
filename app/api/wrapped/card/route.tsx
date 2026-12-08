import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import { getMe } from "@/lib/auth";
import { getPublishedEdition, getWrapped } from "@/lib/wrapped";

// A shareable picture with numbers only: no photos, no names, nobody else's content.
export async function GET() {
  const me = await getMe();
  if (!me || !me.isStudent) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const edition = await getPublishedEdition();
  if (!edition) return NextResponse.json({ error: "Wrapped is not published yet" }, { status: 404 });
  const d = await getWrapped(edition, me.id);
  const label = `${edition.school_year}–${edition.school_year + 1}`;
  const stats: [string, string][] = [
    ["Days active", String(d.stats.daysActive)],
    ["Points earned", String(d.stats.points)],
    ["Events", String(d.stats.events)],
    ["Challenges", String(d.stats.challenges)],
  ];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: "#1f3d2e", color: "#f6f1e4" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 44, opacity: 0.8 }}>My Loop Wrapped</div>
          <div style={{ fontSize: 30, opacity: 0.6 }}>{label}</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 28 }}>
          {stats.map(([label, value]) => (
            <div key={label} style={{ display: "flex", flexDirection: "column", width: 440, padding: 28, borderRadius: 32, background: "#2f5d46" }}>
              <div style={{ fontSize: 96, fontWeight: 700 }}>{value}</div>
              <div style={{ fontSize: 32, opacity: 0.85 }}>{label}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34 }}>
          <span>{d.house ? `${d.house.name} house` : ""}</span>
          <span style={{ opacity: 0.8 }}>Loop · One Loop. Endless Possibilities.</span>
        </div>
      </div>
    ),
    { width: 1080, height: 1080 },
  );
}
