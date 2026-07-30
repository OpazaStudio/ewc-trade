import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { eq, sql } from 'drizzle-orm'
import { db, participants } from '@/lib/db'
import { consommerToken } from '@/lib/auth/tokens-db'
import { signerSession, NOM_COOKIE, optionsCookie } from '@/lib/auth/session'
import { DATE_PURGE } from '@/lib/arena'

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')
  if (!token) return NextResponse.redirect(new URL('/declarer?erreur=lien', request.url))

  const email = await consommerToken(token)
  if (!email) return NextResponse.redirect(new URL('/declarer?erreur=expire', request.url))

  const participant = await db.query.participants.findFirst({
    where: eq(sql`lower(${participants.email})`, email),
  })
  if (!participant) return NextResponse.redirect(new URL('/declarer?erreur=inconnu', request.url))

  await db.update(participants)
    .set({ verifiedAt: new Date() })
    .where(eq(participants.id, participant.id))

  const expiration = new Date(`${DATE_PURGE}T00:00:00Z`)
  const secret = process.env.SESSION_SECRET
  if (!secret) throw new Error('SESSION_SECRET manquant')

  const store = await cookies()
  store.set(NOM_COOKIE, signerSession(participant.id, expiration, secret), optionsCookie(expiration))

  return NextResponse.redirect(new URL('/moi', request.url))
}
