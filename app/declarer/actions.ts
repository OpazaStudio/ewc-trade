'use server'

/**
 * L'entrée du produit : valider le formulaire, enregistrer la déclaration,
 * expédier le lien de connexion.
 *
 * Toute la logique de base vit dans `lib/declaration/enregistrer.ts`, sans
 * dépendance à Next — ce fichier ne fait que traduire son résultat en état
 * de formulaire ou en redirection. C'est ce qui a permis de tester ce
 * chemin, qui n'avait aucune couverture alors que tout le monde y passe.
 */
import { redirect } from 'next/navigation'
import { DUREE_TOKEN_MINUTES } from '@/lib/auth/tokens'
import { emailMagicLien } from '@/lib/email/templates/magic-link'
import { envoyer } from '@/lib/email/client'
import { baseUrl } from '@/lib/config/base-url'
import { enregistrerDeclaration } from '@/lib/declaration/enregistrer'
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

  const enregistrement = await enregistrerDeclaration(resultat.valeurs)
  if (!enregistrement.ok) return { erreur: enregistrement.erreur }

  const lien = `${baseUrl()}/auth/verifier?token=${enregistrement.token}`
  const { sujet, html } = emailMagicLien({ lien, dureeMinutes: DUREE_TOKEN_MINUTES })

  try {
    await envoyer(resultat.valeurs.email, sujet, html)
  } catch (erreur) {
    console.error(
      `[declarerPlace] échec d’envoi du lien magique à ${resultat.valeurs.email} :`,
      erreur,
    )
  }

  // `redirect()` en dernier et HORS de tout `try` : Next l'implémente en
  // levant une exception interne, qu'un `catch` englobant intercepterait.
  redirect('/declarer/envoye')
}
