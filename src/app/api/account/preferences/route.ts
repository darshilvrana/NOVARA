import { NextResponse } from "next/server";
import { notificationPreferences, userPreferences } from "@novara/database/serverless";
import { getAuthContext } from "@/lib/account/auth";
import { readAccountDB, writeAccountDB, toSafeUser } from "@/lib/account/store";
import type { UserPreferences } from "@/lib/account/types";
import { getNeonDb, isPostgresEnabled } from "@/lib/db/neon";
import { verifySameOriginRequest } from "@/lib/security/origin";

export const runtime = "nodejs";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  return NextResponse.json({ preferences: ctx.user.preferences });
}

export async function PATCH(request: Request) {
  const csrfErr = verifySameOriginRequest(request);
  if (csrfErr) return csrfErr;

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: Partial<{
    notifications: Partial<UserPreferences["notifications"]>;
    reading: Partial<UserPreferences["reading"]>;
    appearance: Partial<UserPreferences["appearance"]>;
  }>;
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const nextPrefs: UserPreferences = {
    notifications: {
      ...ctx.user.preferences.notifications,
      ...(body.notifications || {}),
      emailEnabled: false, // no SMTP provider configured
    },
    reading: {
      ...ctx.user.preferences.reading,
      ...(body.reading || {}),
      fontSize: Math.min(28, Math.max(14, body.reading?.fontSize ?? ctx.user.preferences.reading.fontSize)),
      lineHeight: Math.min(2.4, Math.max(1.3, body.reading?.lineHeight ?? ctx.user.preferences.reading.lineHeight)),
      contentWidth: Math.min(920, Math.max(480, body.reading?.contentWidth ?? ctx.user.preferences.reading.contentWidth)),
    },
    appearance: {
      ...ctx.user.preferences.appearance,
      ...(body.appearance || {}),
      language: "en",
    },
  };

  if (isPostgresEnabled()) {
    const db = getNeonDb();
    await db
      .insert(userPreferences)
      .values({
        userId: ctx.user.id,
        theme: nextPrefs.appearance.theme,
        density: nextPrefs.appearance.density,
        language: nextPrefs.appearance.language,
        reducedMotion: nextPrefs.appearance.reducedMotion,
        highContrast: nextPrefs.appearance.highContrast,
        fontScale: Math.round(nextPrefs.appearance.fontScale * 100),
        readerSettings: nextPrefs.reading as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          theme: nextPrefs.appearance.theme,
          density: nextPrefs.appearance.density,
          language: nextPrefs.appearance.language,
          reducedMotion: nextPrefs.appearance.reducedMotion,
          highContrast: nextPrefs.appearance.highContrast,
          fontScale: Math.round(nextPrefs.appearance.fontScale * 100),
          readerSettings: nextPrefs.reading as unknown as Record<string, unknown>,
          updatedAt: new Date(),
        },
      });

    await db
      .insert(notificationPreferences)
      .values({
        userId: ctx.user.id,
        masterEnabled: nextPrefs.notifications.enabled,
        novelUpdates: nextPrefs.notifications.novelUpdates,
        readingReminders: nextPrefs.notifications.readingReminders,
        community: nextPrefs.notifications.community,
        accountSecurity: nextPrefs.notifications.account,
        platformAnnouncements: nextPrefs.notifications.announcements,
        emailEnabled: false,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: notificationPreferences.userId,
        set: {
          masterEnabled: nextPrefs.notifications.enabled,
          novelUpdates: nextPrefs.notifications.novelUpdates,
          readingReminders: nextPrefs.notifications.readingReminders,
          community: nextPrefs.notifications.community,
          accountSecurity: nextPrefs.notifications.account,
          platformAnnouncements: nextPrefs.notifications.announcements,
          emailEnabled: false,
          updatedAt: new Date(),
        },
      });

    return NextResponse.json({
      user: { ...ctx.safeUser, preferences: nextPrefs },
      preferences: nextPrefs,
    });
  }

  const db = readAccountDB();
  const user = db.users.find((u) => u.id === ctx.user.id);
  if (!user) return NextResponse.json({ error: "Account not found" }, { status: 404 });

  user.preferences = nextPrefs;
  user.updatedAt = new Date().toISOString();
  writeAccountDB(db);
  return NextResponse.json({ user: toSafeUser(user), preferences: user.preferences });
}
