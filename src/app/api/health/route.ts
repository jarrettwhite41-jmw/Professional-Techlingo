import { NextResponse } from "next/server";
import { count } from "drizzle-orm";
import { getDb, isUsingRemotePostgres } from "@/db";
import { courses } from "@/db/schema";
import { getAiStatus } from "@/lib/ai";

export async function GET() {
  try {
    const db = await getDb();
    const [{ value: courseCount }] = await db
      .select({ value: count() })
      .from(courses);
    const ai = getAiStatus();

    return NextResponse.json({
      ok: true,
      database: isUsingRemotePostgres() ? "remote_postgres" : "local_pglite",
      courseCount,
      activeAiProvider: ai.activeProvider,
      geminiServerKeyConfigured: ai.hasServerGeminiKey,
      openaiServerKeyConfigured: ai.hasServerOpenAiKey,
      passcodeGateEnabled: Boolean(process.env.APP_PASSWORD?.trim()),
    });
  } catch (error) {
    console.error("GET /api/health error:", error);
    return NextResponse.json(
      {
        ok: false,
        database: isUsingRemotePostgres() ? "remote_postgres" : "local_pglite",
        error:
          error instanceof Error
            ? error.message
            : "Database connectivity check failed",
      },
      { status: 500 }
    );
  }
}
