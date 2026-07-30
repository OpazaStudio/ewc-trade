/**
 * Email « accord confirmé ». Fonction pure : aucun accès base, aucun appel
 * réseau, aucune horloge.
 *
 * C'est le seul des quatre emails où le contact de l'autre participant
 * apparaît — après acceptation de tout le monde dans le cycle. Ne jamais
 * ajouter ce genre de champ à `./proposition.ts`.
 */
import { libelleCategorie, type Categorie, type Porte } from '@/lib/arena'

export interface DonneesAccord {
  categorie: Categorie
  /** Place réellement occupée après l'échange (figée à l'exécution du cycle). */
  assignedPorte: Porte
  assignedRang: number
  assignedPlace: number
  /** Email de la personne dont le destinataire prend la place. Révélé ici, et seulement ici. */
  contactAutre: string
  /** Pseudo de cette même personne, s'il en a renseigné un. */
  pseudoAutre: string | null
  /** Lien vers la page `/accord/[id]`, à montrer sur place si besoin. */
  lienAccord: string
}

export function emailAccord(donnees: DonneesAccord): { sujet: string; html: string } {
  const { categorie, assignedPorte, assignedRang, assignedPlace, contactAutre, pseudoAutre, lienAccord } =
    donnees
  const lienEchappe = echapperHtml(lienAccord)
  const contactEchappe = echapperHtml(contactAutre)
  const cat = libelleCategorie(categorie)
  const nomAutre = pseudoAutre ? echapperHtml(pseudoAutre) : 'cette personne'

  const sujet = `Échange confirmé : rendez-vous porte ${assignedPorte}`

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
      <h1 style="font-size: 20px;">Ton échange est confirmé</h1>
      <p>Tout le monde a accepté. Voici ta nouvelle place, catégorie ${cat} :</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        <tr>
          <td style="padding: 8px 0; color: #666;">Porte</td>
          <td style="padding: 8px 0; font-weight: bold;">${assignedPorte}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #666;">Rang</td>
          <td style="padding: 8px 0; font-weight: bold;">${assignedRang}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #666;">Place</td>
          <td style="padding: 8px 0; font-weight: bold;">${assignedPlace}</td>
        </tr>
      </table>
      <p>Tu prends la place de <strong>${nomAutre}</strong>. Voici son contact, au cas où vous avez besoin de vous coordonner avant le jour J :</p>
      <p style="font-size: 16px; font-weight: bold;">${contactEchappe}</p>
      <p>
        <a href="${lienEchappe}" style="display: inline-block; padding: 12px 20px; background: #111; color: #fff; text-decoration: none; border-radius: 6px;">
          Voir la page de l'accord
        </a>
      </p>
      <p>Cette page récapitule qui est qui dans l'échange — pratique à montrer sur place si besoin.</p>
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
