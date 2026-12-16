import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { userProfile } from "@/db/schema";
import { getOrCreateProfile } from "@/lib/srs";

export async function GET() {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    return NextResponse.json({ profile });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load profile" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const db = await getDb();
    const profile = await getOrCreateProfile(db);
    const body = (await request.json()) as {
      displayName?: string;
      dailyXpGoal?: number;
      heartsEnabled?: boolean;
      refillHearts?: boolean;
      ttsVoice?: string;
      preferredModel?: string;
    };

    const updates: Partial<typeof userProfile.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (typeof body.displayName === "string" && body.displayName.trim()) {
      updates.displayName = body.displayName.trim().slice(0, 48);
    }
    if (typeof body.dailyXpGoal === "number") {
      updates.dailyXpGoal = Math.max(10, Math.min(500, Math.round(body.dailyXpGoal)));
    }
    if (typeof body.heartsEnabled === "boolean") {
      updates.heartsEnabled = body.heartsEnabled;
    }
    if (body.refillHearts) {
      updates.hearts = profile.maxHearts;
    }
    if (typeof body.ttsVoice === "string" && body.ttsVoice.trim()) {
      updates.ttsVoice = body.ttsVoice.trim();
    }
    if (typeof body.preferredModel === "string" && body.preferredModel.trim()) {
      updates.preferredModel = body.preferredModel.trim();
    }

    const [updated] = await db
      .update(userProfile)
      .set(updates)
      .where(eq(userProfile.id, profile.id))
      .returning();

    return NextResponse.json({ profile: updated });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update profile" },
      { status: 500 }
    );
  }
}
