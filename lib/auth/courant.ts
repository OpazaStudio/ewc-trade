import { cookies } from 'next/headers'
import { eq } from 'drizzle-orm'
import { db, participants } from '@/lib/db'
import { verifierSession, NOM_COOKIE } from './session'

export async function participantCourant() {
  const secret = process.env.SESSION_SECRET
  if (!secret) throw new Error('SESSION_SECRET manquant')

  const cookie = (await cookies()).get(NOM_COOKIE)?.value
  if (!cookie) return null

  const id = verifierSession(cookie, secret)
  if (!id) return null

  return (await db.query.participants.findFirst({ where: eq(participants.id, id) })) ?? null
}
