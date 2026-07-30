'use server'

import { redirect } from 'next/navigation'
import { eq, sql } from 'drizzle-orm'
import { db, participants, magicTokens } from '@/lib/db'
import { genererToken, DUREE_TOKEN_MINUTES } from '@/lib/auth/tokens'
import { emailMagicLien } from '@/lib/email/templates/magic-link'
import { envoyer } from '@/lib/email/client'
import { validerDeclaration } from './valider'

export async function declarerPlace(_prev: unknown, formData: FormData) {
  const resultat = validerDeclaration({
    email: formData.get('email')?.toString(),
    categorie: formData.get('categorie')?.toString(),
    porte: formData.get('porte')?.toString(),
    rang: formData.get('rang')?.toString(),
    place: formData.get('place')?.toString(),
    pseudo: formData.get('pseudo')?.toString(),
    flexible: formData.get('flexible')?.toString(),
  })
  if (!resultat.ok) return { erreur: resultat.erreur }

  const v = resultat.valeurs

  const existant = await db.query.participants.findFirst({
    where: eq(sql`lower(${participants.email})`, v.email),
  })

  if (!existant) {
    try {
      await db.insert(participants).values({
        email: v.email, pseudo: v.pseudo, categorie: v.categorie,
        porte: v.porte, rang: v.rang, place: v.place, isFlexible: v.isFlexible,
      })
    } catch {
      // Violation de l'unicité du siège : quelqu'un l'a déjà déclaré.
      return {
        erreur:
          'Ce siège est déjà déclaré par quelqu’un d’autre. Vérifie ta porte, ton rang et ta place.',
      }
    }
  }

  const { token, hash } = genererToken()
  const expiresAt = new Date(Date.now() + DUREE_TOKEN_MINUTES * 60_000)
  await db.insert(magicTokens).values({ tokenHash: hash, email: v.email, expiresAt })

  const lien = `${process.env.NEXT_PUBLIC_BASE_URL}/auth/verifier?token=${token}`
  const { sujet, html } = emailMagicLien({ lien, dureeMinutes: DUREE_TOKEN_MINUTES })

  try {
    await envoyer(v.email, sujet, html)
  } catch (erreur) {
    console.error(`[declarerPlace] échec d’envoi du lien magique à ${v.email} :`, erreur)
  }

  redirect('/declarer/envoye')
}
