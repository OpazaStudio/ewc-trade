import { ROUNDS, DATE_RECAP, DATE_PURGE } from '@/lib/arena'
import { isoJourParis } from '@/lib/rounds/calendrier'
import type { EtatVoyant } from '@/components/bench'

/* ------------------------------------------------------------------ */
/* Calendrier de l'opérateur                                           */
/* ------------------------------------------------------------------ */

export interface EtapeOperateur {
  cle: string
  titre: string
  date: string
  voyant: EtatVoyant
  libelle: string
}

/**
 * Le calendrier vu de la console, qui n'est pas celui du participant.
 *
 * `lib/rounds/calendrier.ts#libelleEtape` répond à « qu'est-ce qui
 * m'attend » et conclut la plupart du temps par « rien à faire d'ici là ».
 * Ici, c'est l'inverse : les trois tours se lancent **à la main**, aucune
 * tâche planifiée ne les déclenche, et rien nulle part ne le rappelle. Ce
 * panneau est ce rappel.
 *
 * Un tour dont la date est passée et qui n'est pas `done` porte le voyant
 * `action` — le seul orange de la page, sur la seule chose qui attend
 * quelqu'un. Le récap et la purge sont planifiés (`vercel.json`) : ils sont
 * là pour information, jamais comme une action.
 */
export function calendrierOperateur(
  lignesRounds: { label: string; status: string }[],
  maintenant: Date,
): EtapeOperateur[] {
  const aujourdhui = isoJourParis(maintenant)
  const statutParLabel = new Map(lignesRounds.map((r) => [r.label, r.status]))

  const tours: EtapeOperateur[] = ROUNDS.map((round) => {
    const statut = statutParLabel.get(round.label)
    if (statut === 'done') {
      return {
        cle: round.label,
        titre: `Tour ${round.label}`,
        date: round.date,
        voyant: 'fait',
        libelle: 'Lancé',
      }
    }
    // `pending` est un tour réservé puis libéré après un échec : à relancer,
    // exactement comme un tour jamais démarré.
    const enRetard = round.date <= aujourdhui
    return {
      cle: round.label,
      titre: `Tour ${round.label}`,
      date: round.date,
      voyant: enRetard ? 'action' : 'attente',
      libelle: enRetard ? 'À lancer' : 'À venir',
    }
  })

  const planifie = (cle: string, titre: string, date: string): EtapeOperateur => ({
    cle,
    titre,
    date,
    voyant: date <= aujourdhui ? 'fait' : 'attente',
    libelle: 'Planifié',
  })

  return [
    ...tours,
    planifie('recap', 'Récapitulatif (tâche planifiée)', DATE_RECAP),
    planifie('purge', 'Purge de la base (tâche planifiée)', DATE_PURGE),
  ]
}
