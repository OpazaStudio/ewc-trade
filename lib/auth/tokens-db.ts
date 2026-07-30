import { and, eq, gt, isNull } from 'drizzle-orm'
import { db, magicTokens } from '@/lib/db'
import { hasherToken } from './tokens'

/** Usage unique : marque le token consommé et renvoie l'email, ou null. */
export async function consommerToken(token: string): Promise<string | null> {
  const hash = hasherToken(token)
  const maintenant = new Date()

  const [consomme] = await db
    .update(magicTokens)
    .set({ usedAt: maintenant })
    .where(and(
      eq(magicTokens.tokenHash, hash),
      isNull(magicTokens.usedAt),
      gt(magicTokens.expiresAt, maintenant),
    ))
    .returning()

  return consomme?.email ?? null
}
