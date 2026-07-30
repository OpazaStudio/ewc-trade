/**
 * Traduit le code d'erreur porté par `/declarer?erreur=...` (produit par
 * `app/auth/verifier/route.ts`) en message affichable. Fonction pure, testable sans Next.
 * Une valeur inconnue ou absente ne doit jamais réafficher le paramètre brut : elle rend `null`.
 */

const MESSAGES_ERREUR: Record<string, string> = {
  lien: "Ce lien est incomplet. Redemande un lien de connexion en déclarant ta place ci-dessous.",
  expire:
    "Ce lien n'est plus valable : il expire au bout de 30 minutes et ne fonctionne qu'une seule fois. Redemande-en un ci-dessous.",
  inconnu: "Aucune place n'est déclarée pour cette adresse. Déclare la tienne ci-dessous.",
}

export function messageErreur(code: string | undefined): string | null {
  if (code === undefined) return null
  return MESSAGES_ERREUR[code] ?? null
}
