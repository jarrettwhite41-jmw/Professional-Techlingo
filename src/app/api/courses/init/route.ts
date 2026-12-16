import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { courses } from "@/db/schema";

export async function POST(request: Request) {
  try {
    const db = await getDb();
    const body = (await request.json()) as {
      title?: string;
      targetPersona?: string;
      targetAudience?: string;
      domain?: string;
    };

    const title = (body.title || "").trim() || "Building Curriculum...";
    const targetPersona =
      (body.targetPersona || "").trim() || "Senior Technical Practitioner";
    const targetAudience =
      (body.targetAudience || "").trim() || "Engineering Peers & Leadership";
    const domain = (body.domain || "").trim() || "Technical Fluency";

    const [created] = await db
      .insert(courses)
      .values({
        title,
        description:
          "Multi-source cumulative fluency course being assembled from your documentation and notes.",
        domain,
        targetPersona,
        targetAudience,
        accentToken: "emerald",
        isSample: false,
      })
      .returning();

    return NextResponse.json({ course: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/courses/init error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to initialize course",
      },
      { status: 500 }
    );
  }
}
