/**
 * Email « proposition reçue ». Fonction pure : aucun accès base, aucun appel
 * réseau, aucune horloge — la date limite est fournie déjà formatée par
 * l'appelant (ex. via `proposals.expiresAt`), jamais recalculée ici.
 *
 * Aucun contact n'est révélé à ce stade : cette interface ne porte
 * volontairement aucun champ d'email ou de pseudo pour l'autre participant.
 * Le contact n'apparaît que dans l'email d'accord (./accord.ts), après
 * acceptation de tout le monde.
 */
import { libelleCategorie, type Categorie, type Porte } from '@/lib/arena'

export interface DonneesProposition {
  categorie: Categorie
  /** Porte actuelle du destinataire (celle de son billet, ou de son dernier accord). */
  porteActuelle: Porte
  /** Porte que ce mouvement propose de rejoindre. */
  porteProposee: Porte
  /** Taille du cycle qui porte cette proposition : 2 (échange direct) ou 3. */
  tailleCycle: 2 | 3
  /** Date limite de réponse, déjà formatée pour l'affichage (ex. "lundi 11 août 2026 à 18h00"). */
  dateLimiteReponse: string
  /** Lien vers la page `/proposition/[id]` pour accepter ou refuser. */
  lien: string
}

export function emailProposition(donnees: DonneesProposition): { sujet: string; html: string } {
  const { categorie, porteActuelle, porteProposee, tailleCycle, dateLimiteReponse, lien } = donnees
  const lienEchappe = echapperHtml(lien)
  const cat = libelleCategorie(categorie)

  const sujet = `Proposition d’échange : porte ${porteActuelle} → porte ${porteProposee}`

  const mentionCycle =
    tailleCycle === 3
      ? `<p><strong>Cet échange concerne trois personnes.</strong> Il ne se fera que si vous acceptez tous les trois — un seul refus annule l'échange pour tout le monde, et chacun garde sa place actuelle.</p>`
      : `<p>Cet échange concerne deux personnes : il ne se fera que si vous acceptez tous les deux.</p>`

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
      <h1 style="font-size: 20px;">Une proposition d'échange pour toi</h1>
      <p>Catégorie ${cat}. Voici ce qui est proposé :</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        <tr>
          <td style="padding: 8px 0; color: #666;">Ta porte actuelle</td>
          <td style="padding: 8px 0; font-weight: bold;">Porte ${porteActuelle}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #666;">Porte proposée</td>
          <td style="padding: 8px 0; font-weight: bold;">Porte ${porteProposee}</td>
        </tr>
      </table>
      ${mentionCycle}
      <p>Aucun contact n'est communiqué à ce stade. Il le sera uniquement si l'échange est confirmé.</p>
      <p><strong>Tu as jusqu'au ${dateLimiteReponse} pour répondre.</strong> Passé ce délai, la proposition expire automatiquement et ta place actuelle reste inchangée.</p>
      <p>
        <a href="${lienEchappe}" style="display: inline-block; padding: 12px 20px; background: #111; color: #fff; text-decoration: none; border-radius: 6px;">
          Voir la proposition
        </a>
      </p>
      ${mentionNonOfficielle}
    </div>
  `.trim()

  return { sujet, html }
}

/** Échappement minimal : toute chaîne interpolée dans le HTML doit passer par ici. */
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
