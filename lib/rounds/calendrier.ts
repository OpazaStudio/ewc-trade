/**
 * Dérive « où en est-on dans le calendrier » à partir de la configuration
 * immuable de `lib/arena.ts`. Fonction pure : aucun accès base, aucun import
 * Next, aucune date recopiée à la main.
 *
 * Pourquoi ce module existe : le produit ne calcule que trois fois, et entre
 * deux tours l'utilisateur n'a strictement rien à faire. C'est le
 * fonctionnement normal — mais quelqu'un qui déclare sa place le 5 août et
 * n'entend rien jusqu'au 9 ne peut pas distinguer « fonctionne comme prévu »
 * de « cassé ». Sans date affichée en permanence, le silence se lit comme une
 * panne. C'est le premier motif d'abandon du produit.
 *
 * La comparaison se fait sur des chaînes ISO (`2026-08-09`), qui s'ordonnent
 * lexicographiquement comme chronologiquement — pas sur des `Date`, dont
 * l'égalité au jour près dépendrait du fuseau du serveur. Le jour courant est
 * résolu explicitement en Europe/Paris : un serveur en UTC placerait sinon le
 * basculement à 2 h du matin, heure française, en plein milieu du délai de
 * réponse d'un tour.
 */
import { ROUNDS, DATE_RECAP, DATE_EVENEMENT, type RoundLabel } from '@/lib/arena'

export type EtapeCalendrier =
  | { type: 'tour'; label: RoundLabel; date: string; delaiHeures: number }
  | { type: 'recap'; date: string }
  | { type: 'evenement'; date: string }
  | { type: 'termine' }

/**
 * Jour courant à Paris, au format `AAAA-MM-JJ`.
 * `fr-CA` est utilisé pour son format de sortie ISO — `fr-FR` rendrait
 * `09/08/2026`, qui ne se compare pas lexicographiquement.
 */
export function isoJourParis(instant: Date): string {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(instant)
}

/**
 * Première échéance encore à venir, le jour même inclus : un tour reste
 * « à venir » pendant toute sa journée, sinon le tableau de bord annoncerait
 * l'échéance suivante alors que le calcul du jour n'a pas encore tourné.
 */
export function prochaineEtape(maintenant: Date): EtapeCalendrier {
  const aujourdhui = isoJourParis(maintenant)

  for (const round of ROUNDS) {
    if (round.date >= aujourdhui) {
      return { type: 'tour', label: round.label, date: round.date, delaiHeures: round.delaiHeures }
    }
  }

  if (DATE_RECAP >= aujourdhui) return { type: 'recap', date: DATE_RECAP }
  if (DATE_EVENEMENT >= aujourdhui) return { type: 'evenement', date: DATE_EVENEMENT }
  return { type: 'termine' }
}

const FORMAT_JOUR = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Paris',
})

/** Midi UTC : à l'abri d'un décalage de fuseau qui ferait basculer d'un jour. */
export function formaterJour(iso: string): string {
  return FORMAT_JOUR.format(new Date(`${iso}T12:00:00Z`))
}

export interface LibelleEtape {
  /** L'échéance elle-même, à mettre en avant. */
  titre: string
  /** Ce que l'utilisateur a à faire d'ici là — souvent : rien. */
  detail: string
}

/**
 * Formulation destinée au tableau de bord. Le second membre de phrase compte
 * autant que le premier : annoncer une date sans dire « rien à faire d'ici
 * là » laisse entière la question que l'utilisateur se pose vraiment.
 */
export function libelleEtape(etape: EtapeCalendrier): LibelleEtape {
  switch (etape.type) {
    case 'tour':
      return {
        titre: `Prochain calcul : ${formaterJour(etape.date)}`,
        detail: `Rien à faire d'ici là. Si une proposition te concerne, elle arrivera par email et tu auras ${etape.delaiHeures} h pour répondre.`,
      }
    case 'recap':
      return {
        titre: `Récapitulatif : ${formaterJour(etape.date)}`,
        detail:
          'Tous les calculs sont passés. Tu recevras par email ta place, celle de tes potes et un point de rendez-vous.',
      }
    case 'evenement':
      return {
        titre: `Finale : ${formaterJour(etape.date)}`,
        detail:
          'Présente ton billet au contrôle comme d’habitude : c’est lui qui compte à l’entrée.',
      }
    case 'termine':
      return {
        titre: 'La finale est passée',
        detail: 'Les données de ce site sont effacées le lendemain de l’événement.',
      }
  }
}
