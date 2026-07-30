import type { Categorie } from '@/lib/arena'

/**
 * Un membre de groupe vérifié, positionné à sa porte EFFECTIVE — celle
 * réellement occupée aujourd'hui (le dernier accord exécuté le concernant,
 * sinon la place déclarée — voir lib/rounds/effective-position.ts), jamais
 * la porte imprimée sur le billet.
 *
 * Le champ s'appelle `porteEffective`, pas `porte` : brancher par erreur la
 * porte déclarée (`participants.porte`) ici compilerait sans le moindre
 * avertissement, mais aucun échange exécuté n'apparaîtrait plus jamais dans
 * le compte — silencieusement faux, exactement ce que ce module existe pour
 * éviter.
 */
export interface ParticipantRegroupement {
  id: string
  groupId: string | null
  categorie: Categorie
  porteEffective: string
}

/**
 * Nombre de personnes « effectivement regroupées » : des membres d'un même
 * GROUPE et d'une même CATÉGORIE qui partagent aujourd'hui la même porte
 * effective. Les deux conditions sont nécessaires, chacune pour une raison
 * différente :
 *
 * - Même groupe : deux inconnus qui se trouvent dans la même porte ne sont
 *   pas « regroupés » — ce site ne les a mis en relation avec personne.
 *   Un participant sans groupe (`groupId: null`, y compris un solo
 *   flexible) n'est donc jamais compté : la notion de regroupement n'existe
 *   pas sans un groupe à rejoindre.
 * - Même catégorie : deux membres d'un même groupe, dans la même porte, mais
 *   de catégories différentes ne sont PAS regroupés au sens du site — un
 *   échange ne franchit jamais une catégorie (spec §7, fixture 5), donc
 *   aucun échange ne les concerne. Les compter grossirait le nombre affiché
 *   sans qu'aucun mécanisme du site n'y soit pour quoi que ce soit.
 *
 * Un regroupement partiel compte pour ce qu'il est, pas plus, pas moins :
 * dans un trio dont deux partagent une porte et un est ailleurs, exactement
 * deux sont comptés (cohérent avec la spec §7 : « un regroupement partiel
 * est un résultat acceptable » — il faut l'annoncer honnêtement, pas le
 * masquer, mais pas le sous-compter non plus).
 */
export function compterRegroupes(participants: ParticipantRegroupement[]): number {
  // Clé composite groupe+catégorie : dans un groupe multi-catégories (Or et
  // Bronze mélangés), un membre Or ne doit jamais compter un membre Bronze
  // de la même porte comme regroupé avec lui. "::" ne peut apparaître ni
  // dans un UUID ni dans une valeur de `Categorie` : la clé ne peut jamais
  // collisionner entre deux couples (groupe, catégorie) distincts.
  const effectifsParPorte = new Map<string, Map<string, number>>()

  for (const p of participants) {
    if (p.groupId === null) continue
    const cleGroupeCategorie = `${p.groupId}::${p.categorie}`
    let parPorte = effectifsParPorte.get(cleGroupeCategorie)
    if (!parPorte) {
      parPorte = new Map<string, number>()
      effectifsParPorte.set(cleGroupeCategorie, parPorte)
    }
    parPorte.set(p.porteEffective, (parPorte.get(p.porteEffective) ?? 0) + 1)
  }

  let total = 0
  for (const parPorte of effectifsParPorte.values()) {
    for (const effectif of parPorte.values()) {
      if (effectif >= 2) total += effectif
    }
  }
  return total
}
