/**
 * Email « récap J-1 ». Le plus important des quatre : c'est lui qui termine
 * le travail le jour J, pas l'algorithme. Fonction pure : aucun accès base,
 * aucun appel réseau, aucune horloge — la date de l'événement est fournie
 * déjà formatée par l'appelant, jamais recalculée ici.
 */
import { libelleCategorie, type Categorie, type Porte } from '@/lib/arena'

export interface PlaceRecap {
  porte: Porte
  rang: number
  place: number
}

export interface MembreRecap {
  pseudo: string | null
  /** Place réellement occupée par ce membre (celle où il faut le chercher, pas celle du billet). */
  porte: Porte
  rang: number
  place: number
}

export interface DonneesRecap {
  pseudo: string | null
  categorie: Categorie
  /** La place qui figure sur le billet du destinataire, telle que déclarée — jamais modifiée. */
  billet: PlaceRecap
  /** La place où le destinataire doit réellement s'asseoir demain. */
  assise: PlaceRecap
  /** Porte cible du groupe, devant laquelle se donner rendez-vous. */
  porteCible: Porte
  /** Date de l'événement, déjà formatée pour l'affichage (ex. "dimanche 23 août 2026"). */
  dateEvenement: string
  /** Tout le groupe, avec la place réelle de chacun — pour se retrouver sur place. */
  membres: MembreRecap[]
}

/**
 * Script suggéré, à adresser à un voisin déjà assis sur place pour obtenir
 * qu'il se décale d'un siège. Repris tel quel du brief, caractères
 * d'origine compris (apostrophes droites) : ce n'est pas une promesse du
 * site (qui ne garantit que la porte, jamais le siège), c'est une phrase à
 * dire une fois sur place, entre spectateurs.
 */
const SCRIPT_VOISIN = "Salut, on est un groupe de 4 éparpillés sur ce rang. Est-ce que ça t'embête de te décaler d'une place pour qu'on soit ensemble ?"

export function emailRecap(donnees: DonneesRecap): { sujet: string; html: string } {
  const { pseudo, categorie, billet, assise, porteCible, dateEvenement, membres } = donnees
  const cat = libelleCategorie(categorie)
  const salutation = pseudo ? `Salut ${echapperHtml(pseudo)},` : 'Salut,'

  const sujet = `Récap avant demain : rendez-vous porte ${porteCible}`

  const ligneMembres = membres
    .map((m) => {
      const nom = m.pseudo ? echapperHtml(m.pseudo) : 'Sans pseudo'
      return `
        <tr>
          <td style="padding: 6px 8px; border-bottom: 1px solid #eee;">${nom}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #eee;">Porte ${m.porte}, rang ${m.rang}, place ${m.place}</td>
        </tr>
      `
    })
    .join('')

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; color: #1a1a1a;">
      <h1 style="font-size: 20px;">${salutation} c'est demain</h1>
      <p>${dateEvenement}, catégorie ${cat}. Voici ce qu'il faut savoir avant d'arriver.</p>

      <h2 style="font-size: 16px; margin-top: 24px;">Deux places, ne les confonds pas</h2>
      <table style="width: 100%; border-collapse: collapse; margin: 12px 0;">
        <tr>
          <td style="padding: 8px; background: #f5f5f5;">
            <div style="color: #666; font-size: 12px; text-transform: uppercase;">Ton billet indique</div>
            <div style="font-weight: bold;">Porte ${billet.porte}, rang ${billet.rang}, place ${billet.place}</div>
          </td>
        </tr>
        <tr><td style="height: 8px;"></td></tr>
        <tr>
          <td style="padding: 8px; background: #eef7ee;">
            <div style="color: #666; font-size: 12px; text-transform: uppercase;">Tu vas t'asseoir</div>
            <div style="font-weight: bold;">Porte ${assise.porte}, rang ${assise.rang}, place ${assise.place}</div>
          </td>
        </tr>
      </table>
      <p>Le billet ne change pas : c'est le contrôle à l'entrée qui compte. La place à occuper une fois entré, c'est la seconde ligne.</p>

      <h2 style="font-size: 16px; margin-top: 24px;">Le groupe, porte par porte</h2>
      <table style="width: 100%; border-collapse: collapse; margin: 12px 0;">
        ${ligneMembres}
      </table>

      <h2 style="font-size: 16px; margin-top: 24px;">Rendez-vous</h2>
      <p><strong>Devant la porte ${porteCible}, 45 minutes avant le début.</strong> C'est le point de repère le plus simple pour se retrouver avant d'entrer.</p>

      <h2 style="font-size: 16px; margin-top: 24px;">Une fois assis, pas tout à fait ensemble ?</h2>
      <p>Le site vous met dans la même porte, pas sur les mêmes sièges : ça se règle en dix secondes sur place, en discutant avec votre voisin.</p>
      <blockquote style="margin: 12px 0; padding: 12px 16px; border-left: 3px solid #111; background: #f9f9f9; font-style: italic;">
        « ${SCRIPT_VOISIN} »
      </blockquote>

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
