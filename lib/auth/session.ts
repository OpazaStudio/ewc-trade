import { createHmac, timingSafeEqual } from 'node:crypto'

export const NOM_COOKIE = 'ewc_session'

/**
 * Auth maison, sans librairie : `participantId.timestampExpiration.signature`.
 * Pas de table de sessions — le projet est purgé le 24 août, la révocation
 * fine n'a pas d'intérêt ici.
 */
export function signerSession(participantId: string, expiresAt: Date, secret: string): string {
  const charge = `${participantId}.${expiresAt.getTime()}`
  return `${charge}.${signer(charge, secret)}`
}

export function verifierSession(
  valeur: string,
  secret: string,
  maintenant: Date = new Date(),
): string | null {
  const parts = valeur.split('.')
  if (parts.length !== 3) return null
  const [participantId, expiration, signature] = parts

  const attendue = signer(`${participantId}.${expiration}`, secret)
  if (!egalesEnTempsConstant(signature, attendue)) return null

  const expire = Number(expiration)
  if (!Number.isFinite(expire) || expire <= maintenant.getTime()) return null

  return participantId
}

export function optionsCookie(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'lax' as const,
    path: '/',
    expires: expiresAt,
  }
}

function signer(charge: string, secret: string): string {
  return createHmac('sha256', secret).update(charge).digest('base64url')
}

function egalesEnTempsConstant(a: string, b: string): boolean {
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}
