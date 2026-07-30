/**
 * Email « lien magique ». Fonction pure : aucun accès base, aucun appel
 * réseau, aucune horloge — le lien et sa durée de validité sont fournis par
 * l'appelant, jamais recalculés ici.
 */

export interface DonneesMagicLien {
  /** URL complète de connexion (ex. `${NEXT_PUBLIC_BASE_URL}/auth/verifier?token=...`). */
  lien: string
  /** Durée de validité du lien, en minutes (30 aujourd'hui — @/lib/auth/tokens#DUREE_TOKEN_MINUTES). */
  dureeMinutes: number
}

export function emailMagicLien(donnees: DonneesMagicLien): { sujet: string; html: string } {
  const { lien, dureeMinutes } = donnees
  const lienEchappe = echapperHtml(lien)

  const sujet = `Ton lien de connexion (valable ${dureeMinutes} minutes)`

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
      <h1 style="font-size: 20px;">Ton lien de connexion</h1>
      <p>Clique sur le lien ci-dessous pour accéder à ton espace.</p>
      <p>
        <a href="${lienEchappe}" style="display: inline-block; padding: 12px 20px; background: #111; color: #fff; text-decoration: none; border-radius: 6px;">
          Me connecter
        </a>
      </p>
      <p>Ou copie ce lien dans ton navigateur : <br>${lienEchappe}</p>
      <p><strong>Ce lien est valable ${dureeMinutes} minutes</strong> et ne fonctionne qu'une seule fois. Passé ce délai, redemande-en un depuis le site.</p>
      <p>Si tu n'es pas à l'origine de cette demande, ignore simplement cet email.</p>
      ${mentionNonOfficielle}
    </div>
  `.trim()

  return { sujet, html }
}

/** Échappement minimal : le pseudo, l'email ou le lien interpolés ne doivent jamais casser le HTML. */
function echapperHtml(valeur: string): string {
  return valeur
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/**
 * Mention obligatoire sur les quatre emails. Texte identique à
 * `components/BandeauNonOfficiel.tsx` — à ne pas faire diverger.
 */
const mentionNonOfficielle =
  '<p style="margin-top: 24px; padding-top: 12px; border-top: 1px solid #ddd; font-size: 12px; color: #666;">' +
  'Site non officiel, sans lien avec l’EWC, l’ESL ou l’Accor Arena.' +
  '</p>'
