import { eq, and, lt } from "drizzle-orm";
import { db } from "../db";
import { mobileRefreshTokens, type MobileRefreshToken, type InsertMobileRefreshToken } from "@shared/schema";

export class MobileStorageModule {
  async createMobileRefreshToken(tokenData: InsertMobileRefreshToken): Promise<MobileRefreshToken> {
    const [token] = await db
      .insert(mobileRefreshTokens)
      .values(tokenData)
      .returning();
    return token;
  }

  async getMobileRefreshToken(token: string): Promise<MobileRefreshToken | undefined> {
    const [result] = await db
      .select()
      .from(mobileRefreshTokens)
      .where(eq(mobileRefreshTokens.token, token))
      .limit(1);
    return result;
  }

  async updateMobileRefreshTokenLastUsed(tokenId: string): Promise<void> {
    await db
      .update(mobileRefreshTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(mobileRefreshTokens.id, tokenId));
  }

  async revokeMobileRefreshToken(token: string): Promise<void> {
    await db
      .update(mobileRefreshTokens)
      .set({ isRevoked: true })
      .where(eq(mobileRefreshTokens.token, token));
  }

  async revokeAllMobileRefreshTokens(userId: string): Promise<void> {
    await db
      .update(mobileRefreshTokens)
      .set({ isRevoked: true })
      .where(eq(mobileRefreshTokens.userId, userId));
  }

  async cleanupExpiredRefreshTokens(): Promise<number> {
    const result = await db
      .delete(mobileRefreshTokens)
      .where(
        and(
          lt(mobileRefreshTokens.expiresAt, new Date()),
          eq(mobileRefreshTokens.isRevoked, false)
        )
      )
      .returning();
    return result.length;
  }
}

export const mobileStorageModule = new MobileStorageModule();
