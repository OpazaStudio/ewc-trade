import { connection } from 'next/server'
import { cookies } from 'next/headers'
import { timingSafeEqual } from 'node:crypto'
import { count } from 'drizzle-orm'
import { db, participants, groups, cycles, proposals, rounds } from '@/lib/db'
import { CATEGORIES, ROUNDS, libelleCategorie } from '@/lib/arena'
import { formaterJour } from '@/lib/rounds/calendrier'
import { calendrierOperateur } from '@/lib/admin/calendrier-operateur'
import { positionsEffectives } from '@/lib/rounds/effective-position'
import {
  resumerEtat,
  libelleSituation,
  estEligible,
  type LigneGroupe,
  type Tableau,
} from '@/lib/admin/tableau'
import { Panneau, Afficheur, Voyant, type EtatVoyant } from '@/components/bench'
import { lancerTourAdmin, expirerPropositionsAdmin, declencherRecapAdmin } from './actions'

/**
 * Console d'administration. Protégée par `ADMIN_SECRET`, passé en query
 * (`?secret=...`) ou en cookie — un mécanisme volontairement léger (le brief
 * le dit explicitement : « un secret dans une variable d'environnement n'est
 * pas une authentification sérieuse »), pas une session, pas de compte.
 *
 * Règle qui gouverne toute cette page : agrégats SEULEMENT. Aucun email,
 * aucun pseudo, aucun rang, aucune place, et aucun code de groupe — chaque
 * groupe porte une référence dérivée de son UUID (voir
 * `lib/admin/tableau.ts#referenceAnonyme`), parce qu'une console faite pour
 * être regardée finit en capture d'écran et que ces quatre lettres sont un
 * droit d'entrée, pas une étiquette. Rien ne descend sous la granularité de
 * la porte : une console d'admin n'est pas un blanc-seing pour abandonner la
 * collecte minimale annoncée sur `/mentions`.
 *
 * La lecture de l'état est déportée dans `lib/admin/tableau.ts`, fonction
 * pure et testée — même partage qu'entre `diagnostiquer()` et
 * `app/groupe/[code]/page.tsx`. Cette page ne fait que lire les lignes et
 * les rendre.
 *
 * `connection()` force le rendu dynamique — même raison que `app/page.tsx` :
 * ni les statistiques ni le résultat de la vérification du secret ne
 * doivent jamais être figés au moment du `next build`.
 *
 * Les trois sections d'action (lancer un tour, expirer, récaps) sont
 * restées telles quelles, dans les classes Tailwind d'origine : elles
 * portent la seule opération irréversible du produit derrière une
 * confirmation faite à la main, et l'ajout de statistiques n'est pas une
 * raison d'y toucher. Le décalage visuel avec les panneaux ci-dessus est
 * assumé et documenté dans DESIGN.md.
 *
 * Pas de composant client ici : les trois actions sont des formulaires HTML
 * ordinaires postant vers des Server Actions, et la « confirmation » exigée
 * pour lancer un tour ou déclencher les récaps est un vrai second aller-retour
 * serveur (lien `?confirmer=...` qui révèle le formulaire réel), pas une
 * boîte de dialogue JavaScript.
 */
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await connection()

  const sp = await searchParams
  const secretFourni = unParam(sp.secret) ?? (await cookies()).get('admin_secret')?.value ?? null

  if (!secretFourni || !secretValide(secretFourni)) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Administration</h1>
        <p className="text-neutral-400">
          Accès refusé. Ajoute le secret administrateur à l&apos;URL, par exemple{' '}
          <code>/admin?secret=ta-valeur</code>.
        </p>
      </div>
    )
  }
  const secret = secretFourni

  const message = unParam(sp.message)
  const confirmer = unParam(sp.confirmer)

  const [lignesParticipants, lignesGroupes, statutsCycles, statutsPropositions] =
    await Promise.all([
      db
        .select({
          id: participants.id,
          categorie: participants.categorie,
          porte: participants.porte,
          groupId: participants.groupId,
          verifiedAt: participants.verifiedAt,
          settledAt: participants.settledAt,
          isFlexible: participants.isFlexible,
        })
        .from(participants),
      db.select({ id: groups.id, lockedAt: groups.lockedAt }).from(groups),
      db.select({ statut: cycles.status, total: count() }).from(cycles).groupBy(cycles.status),
      db
        .select({ statut: proposals.status, total: count() })
        .from(proposals)
        .groupBy(proposals.status),
    ])

  // La place réellement occupée, jamais celle du billet : un accord exécuté
  // n'écrit pas sur `participants.porte`. Cette règle n'est écrite qu'à un
  // seul endroit (`lib/rounds/effective-position.ts`) et c'est le même que
  // celui dont se sert le lancement d'un tour — la console ne peut donc pas
  // diverger en silence de ce que le moteur voit.
  const positions = await positionsEffectives(lignesParticipants.map((l) => l.id))

  const tableau = resumerEtat(
    lignesParticipants.map((l) => ({
      id: l.id,
      categorie: l.categorie,
      porteDeclaree: l.porte,
      porteEffective: positions.get(l.id)?.porte ?? l.porte,
      groupId: l.groupId,
      verifie: l.verifiedAt !== null,
      regle: l.settledAt !== null,
      flexible: l.isFlexible,
    })),
    lignesGroupes.map((g) => ({ id: g.id, verrouille: g.lockedAt !== null })),
  )

  const groupesTotal = lignesGroupes.length
  const groupesVerrouilles = lignesGroupes.filter((g) => g.lockedAt !== null).length
  const etapes = calendrierOperateur(await db.select().from(rounds), new Date())

  return (
    <div className="space-y-8">
      <h1 className="text-xl font-semibold">Administration</h1>
      <p className="text-sm leading-relaxed text-legende">
        Agrégats uniquement : ni email, ni pseudo, ni rang, ni place, ni code de groupe. Les
        groupes portent une référence dérivée de leur identifiant — cette page peut être
        photographiée sans donner à personne le moyen d&apos;entrer dans un groupe. Rien ne descend
        sous la porte : le rang et la place n&apos;entrent jamais dans l&apos;algorithme, et le site
        ne promet pas des sièges voisins.
      </p>

      {message ? (
        <p role="status" className="rounded border border-neutral-700 bg-neutral-900 px-4 py-3 text-sm text-neutral-200">
          {message}
        </p>
      ) : null}

      {/* Placé avant les afficheurs : à 20 h le 16 août, « qu'est-ce que je
          dois faire maintenant » passe avant « comment ça se passe ». Les
          trois tours se lancent à la main et aucune tâche planifiée ne le
          rappelle — ce panneau est le seul rappel qui existe. */}
      <Panneau etiquette="Calendrier">
        <ul>
          {etapes.map((etape) => (
            <li
              key={etape.cle}
              className="flex items-baseline justify-between gap-4 border-t border-arete/40 py-2.5 first:border-t-0 first:pt-0"
            >
              <span className="min-w-0">
                <span className="block text-os">{etape.titre}</span>
                <span className="chiffres mt-0.5 block text-sm text-legende">
                  {formaterJour(etape.date)}
                </span>
              </span>
              <span className="shrink-0">
                <Voyant etat={etape.voyant} libelle={etape.libelle} />
              </span>
            </li>
          ))}
        </ul>
      </Panneau>

      {/* La réponse à « est-ce que ça marche », en trois nombres. Le reste de
          la page explique ces trois-là ; il ne les concurrence pas. */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Afficheur
          etiquette="Groupes réunis"
          valeur={`${tableau.regroupement.reunis} / ${tableau.regroupement.lots}`}
          detail={
            `Un groupe compte une fois par catégorie qu’il mélange. Réuni = tous ses membres derrière la même porte.` +
            (tableau.regroupement.seuls > 0
              ? ` ${tableau.regroupement.seuls} groupe${tableau.regroupement.seuls > 1 ? 's' : ''} à un seul membre exclu${tableau.regroupement.seuls > 1 ? 's' : ''} du compte : rien à y résoudre.`
              : '')
          }
        />
        {/* Étiquettes tenues sur une seule ligne : trois afficheurs côte à
            côte doivent poser leurs valeurs sur la même ligne de base, et une
            étiquette qui passe à la ligne décale la sienne. */}
        <Afficheur
          etiquette="Dont par échange"
          valeur={String(tableau.regroupement.parEchange)}
          detail={
            `Dispersés sur leurs billets, réunis depuis. C’est exactement ce que le site produit.` +
            (tableau.regroupement.enProgres > 0
              ? ` ${tableau.regroupement.enProgres} autre${tableau.regroupement.enProgres > 1 ? 's se sont rapprochés' : ' s’est rapproché'} sans être encore réuni${tableau.regroupement.enProgres > 1 ? 's' : ''}.`
              : '')
          }
        />
        <Afficheur
          etiquette="Éligibles au tour"
          valeur={`${tableau.eligibles} / ${tableau.total}`}
          detail="Les autres sont hors-jeu pour une raison nommée, juste en dessous."
        />
      </div>

      <Panneau etiquette="Qui entre dans le prochain tour">
        <p className="mb-4 text-sm leading-relaxed text-mastic">
          Ces six lignes se partagent tout le monde, sans recouvrement : leur somme fait les{' '}
          <span className="chiffres">{tableau.total}</span> déclarations. Chaque personne absente du
          matching l’est pour une seule raison, et cette raison se corrige.
        </p>
        <ul>
          {tableau.situations.map(({ situation, total }) => {
            const { titre, detail } = libelleSituation(situation)
            const voyant = estEligible(situation)
              ? { etat: 'fait' as const, libelle: 'Entre' }
              : situation === 'regle'
                ? { etat: 'annule' as const, libelle: 'Sorti' }
                : { etat: 'attente' as const, libelle: 'N’entre pas' }
            return (
              <li
                key={situation}
                className="flex items-baseline gap-4 border-t border-arete/40 py-3 first:border-t-0 first:pt-0"
              >
                <span className="chiffres w-10 shrink-0 text-right text-lg text-os">{total}</span>
                <span className="min-w-0">
                  <span className="block text-os">{titre}</span>
                  <span className="mt-0.5 block text-sm leading-relaxed text-legende">
                    {detail}
                  </span>
                </span>
                <span className="ml-auto shrink-0">
                  <Voyant etat={voyant.etat} libelle={voyant.libelle} />
                </span>
              </li>
            )
          })}
        </ul>
        <p className="mt-4 text-sm leading-relaxed text-legende">
          Les deux premières lignes reprennent mot pour mot la condition d’entrée du moteur : membre
          d’un groupe verrouillé, ou seul et flexible.{' '}
          <span className="chiffres">{tableau.flexibles}</span> participant
          {tableau.flexibles > 1 ? 's ont' : ' a'} coché la flexibilité, groupe ou non.
        </p>
      </Panneau>

      <Panneau etiquette="Groupes">
        <p className="mb-4 text-sm leading-relaxed text-mastic">
          {groupesVerrouilles} verrouillé{groupesVerrouilles > 1 ? 's' : ''} sur {groupesTotal}.
          Une ligne par groupe et par catégorie : un échange ne franchit jamais une catégorie, donc
          les membres Or et Argent d’un même groupe ne pourront jamais se rejoindre. Les plus
          dispersés d’abord.
        </p>
        <TableGroupes lignes={tableau.groupes} />
      </Panneau>

      <Panneau etiquette="Places par porte">
        <TablePortes portes={tableau.portes} total={tableau.total} />
        <p className="mt-4 text-sm leading-relaxed text-legende">
          Places réellement occupées, accords compris. Ces totaux ne bougeront jamais d’un tour à
          l’autre : un cycle permute des places entre portes — chaque porte quittée est aussi une
          porte rejointe — il n’en crée ni n’en supprime. Ce qui change, c’est qui se trouve
          derrière quelle porte, et ça se lit sur le tableau des groupes.
        </p>
      </Panneau>

      <div className="grid gap-3 sm:grid-cols-2">
        <Panneau etiquette="Propositions">
          <ListeStatuts
            lignes={statutsPropositions}
            ordre={[
              ['pending', 'En attente'],
              ['accepted', 'Acceptées'],
              ['refused', 'Refusées'],
              ['expired', 'Expirées'],
            ]}
          />
        </Panneau>
        <Panneau etiquette="Cycles">
          <ListeStatuts
            lignes={statutsCycles}
            ordre={[
              ['pending', 'En attente'],
              ['executed', 'Exécutés'],
              ['cancelled', 'Annulés'],
            ]}
          />
        </Panneau>
      </div>

      <section className="space-y-3 border-t border-neutral-800 pt-6">
        <h2 className="text-sm uppercase tracking-wide text-neutral-400">Lancer un tour</h2>
        {confirmer !== 'tour' ? (
          <>
            <p className="text-sm text-amber-200">
              Calcule un nouveau jeu d&apos;échanges et envoie un email de proposition à chaque
              participant concerné. Pas réversible depuis cette console.
            </p>
            <a
              href={`/admin?${new URLSearchParams({ secret, confirmer: 'tour' }).toString()}`}
              className="inline-block rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-100"
            >
              Continuer
            </a>
          </>
        ) : (
          <form action={lancerTourAdmin} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="secret" value={secret} />
            <div>
              <label htmlFor="label" className="mb-1 block text-sm text-neutral-300">
                Tour
              </label>
              <select
                id="label"
                name="label"
                className="rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-neutral-100"
              >
                {ROUNDS.map((r) => (
                  <option key={r.label} value={r.label}>
                    {r.label} ({r.date})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="rounded bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900"
            >
              Confirmer et lancer
            </button>
          </form>
        )}
      </section>

      <section className="space-y-3 border-t border-neutral-800 pt-6">
        <h2 className="text-sm uppercase tracking-wide text-neutral-400">Propositions dépassées</h2>
        <form action={expirerPropositionsAdmin}>
          <input type="hidden" name="secret" value={secret} />
          <button
            type="submit"
            className="rounded border border-neutral-700 px-4 py-2 text-sm text-neutral-100"
          >
            Expirer les propositions dépassées
          </button>
        </form>
      </section>

      <section className="space-y-3 border-t border-neutral-800 pt-6">
        <h2 className="text-sm uppercase tracking-wide text-neutral-400">Récaps</h2>
        {confirmer !== 'recap' ? (
          <>
            <p className="text-sm text-amber-200">
              Envoie immédiatement le récap à chaque participant vérifié. Pas réversible : un
              email déjà parti ne peut pas être rappelé.
            </p>
            <a
              href={`/admin?${new URLSearchParams({ secret, confirmer: 'recap' }).toString()}`}
              className="inline-block rounded border border-neutral-700 px-3 py-2 text-sm text-neutral-100"
            >
              Continuer
            </a>
          </>
        ) : (
          <form action={declencherRecapAdmin}>
            <input type="hidden" name="secret" value={secret} />
            <button
              type="submit"
              className="rounded bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900"
            >
              Confirmer et envoyer les récaps
            </button>
          </form>
        )}
      </section>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */

/**
 * De vraies tables HTML : ces données SONT tabulaires, et un lecteur
 * d'écran a besoin des en-têtes pour annoncer « porte K, Argent, 4 » plutôt
 * que trois nombres orphelins. `overflow-x-auto` sur l'enveloppe, jamais sur
 * la page — le corps du document ne défile jamais horizontalement.
 */
/**
 * `whitespace-nowrap` plutôt qu'une largeur minimale : une coordonnée
 * (« K · M · O ») et un état (« Dispersé sur 3 ») cassés en deux lignes se
 * lisent mal et font mentir l'alignement des colonnes. Les cellules restent
 * donc entières, la table prend la largeur qu'il lui faut, et l'enveloppe ne
 * défile horizontalement que quand elle dépasse vraiment — jamais le corps
 * du document.
 */
const CELLULE = 'whitespace-nowrap px-2 py-2 text-left align-baseline'
const ENTETE = `${CELLULE} legende text-legende font-normal`

/**
 * `seul` n'est ni une réussite ni un échec : il n'y a rien à résoudre. Le
 * voyant éteint le dit sans le compter, là où « Réuni » le ferait passer
 * pour un succès et « Dispersé » pour un problème.
 */
const ETAT_LOT: Record<LigneGroupe['etat'], { voyant: EtatVoyant; libelle: string }> = {
  reuni: { voyant: 'fait', libelle: 'Réuni' },
  disperse: { voyant: 'attente', libelle: 'Dispersé' },
  seul: { voyant: 'annule', libelle: 'Seul' },
}

function TableGroupes({ lignes }: { lignes: LigneGroupe[] }) {
  if (lignes.length === 0) {
    return <p className="text-sm text-mastic">Aucun groupe pour le moment.</p>
  }

  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">
          Groupes, une ligne par catégorie, les plus dispersés en premier
        </caption>
        <thead>
          <tr className="border-b border-arete/40">
            <th scope="col" className={ENTETE}>
              Réf
            </th>
            <th scope="col" className={ENTETE}>
              Catégorie
            </th>
            <th scope="col" className={ENTETE}>
              Membres
            </th>
            <th scope="col" className={ENTETE}>
              Portes
            </th>
            {/* État avant Tour : c'est la colonne qui répond à la question
                que la page pose. Sur une table qui peut défiler, la réponse
                ne se met pas derrière le contexte. */}
            <th scope="col" className={ENTETE}>
              État
            </th>
            <th scope="col" className={ENTETE}>
              Tour
            </th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne) => (
            <tr
              key={`${ligne.reference}-${ligne.categorie}`}
              className="border-t border-arete/40 first:border-t-0"
            >
              <th scope="row" className={`${CELLULE} chiffres font-normal text-legende`}>
                {ligne.reference}
              </th>
              <td className={`${CELLULE} text-mastic`}>{libelleCategorie(ligne.categorie)}</td>
              <td className={`${CELLULE} chiffres text-os`}>
                {ligne.membres}
                {ligne.regles > 0 ? (
                  <span className="text-legende"> · {ligne.regles} réglé{ligne.regles > 1 ? 's' : ''}</span>
                ) : null}
              </td>
              {/* La seule colonne de largeur imprévisible : un lot éparpillé
                  sur six portes, avec sa flèche, tient trois fois la largeur
                  d'une autre cellule. Elle passe donc à la ligne, là où les
                  autres restent d'un bloc — et il lui faut une largeur
                  maximale explicite pour ça : dans une enveloppe qui défile
                  horizontalement, une table n'est jamais contrainte, elle
                  grandit, et `whitespace-normal` seul ne se déclenche jamais.
                  Mesuré : sans ce plafond, un lot à six portes portait la
                  table à 872 px pour 608 px d'enveloppe et sortait la colonne
                  « Tour » de l'écran — sur les groupes les plus dispersés,
                  c'est-à-dire exactement ceux qu'on vient regarder. */}
              <td className={`${CELLULE} chiffres text-os`}>
                {/* Plafond de largeur ET retour à la ligne portés par un bloc
                    à l'intérieur de la cellule, jamais par le `<td>` — deux
                    raisons mesurées, pas une :
                    · l'algorithme de table ignore `max-width` sur une
                      cellule (table à 679 px pour 608 px d'enveloppe) ;
                    · `whitespace-normal` ajouté après `whitespace-nowrap`
                      dans la même chaîne de classes ne gagne pas : à
                      spécificité égale, c'est l'ordre dans la feuille
                      Tailwind qui tranche, pas celui de l'attribut. Sur le
                      bloc, la règle n'a plus de concurrente — elle ne fait
                      qu'écraser une valeur héritée. */}
                <span className="block max-w-36 whitespace-normal">
                {ligne.portesChangees ? (
                  // Dès que les portes occupées diffèrent de celles des
                  // billets, pas seulement à la réunion complète : passer de
                  // quatre portes à deux est le résultat normal d'un tour
                  // intermédiaire, et l'afficher comme un statu quo
                  // montrerait le site inerte au milieu de la campagne.
                  <>
                    <span className="text-legende">
                      {ligne.portesDeclarees.join(' · ')} →{' '}
                    </span>
                    {ligne.portesEffectives.join(' · ')}
                  </>
                ) : (
                  ligne.portesEffectives.join(' · ')
                )}
                </span>
              </td>
              <td className={CELLULE}>
                {/* Pas « dispersé sur 3 » : la colonne des portes montre déjà
                    les trois. Répéter le compte volerait de la largeur à la
                    seule colonne qui répond à la question. */}
                <Voyant
                  etat={ETAT_LOT[ligne.etat].voyant}
                  libelle={ETAT_LOT[ligne.etat].libelle}
                />
              </td>
              <td className={CELLULE}>
                <Voyant
                  etat={ligne.verrouille ? 'fait' : 'attente'}
                  libelle={ligne.verrouille ? 'Verrouillé' : 'Ouvert'}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TablePortes({
  portes,
  total,
}: {
  portes: Tableau['portes']
  total: number
}) {
  if (portes.length === 0) {
    return <p className="text-sm text-mastic">Aucune place déclarée pour le moment.</p>
  }

  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Places réellement occupées, par porte et par catégorie</caption>
        <thead>
          <tr className="border-b border-arete/40">
            <th scope="col" className={ENTETE}>
              Porte
            </th>
            {CATEGORIES.map((categorie) => (
              <th key={categorie} scope="col" className={ENTETE}>
                {libelleCategorie(categorie)}
              </th>
            ))}
            <th scope="col" className={ENTETE}>
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {portes.map((ligne) => (
            <tr key={ligne.porte} className="border-t border-arete/40 first:border-t-0">
              <th scope="row" className={`${CELLULE} chiffres font-normal text-os`}>
                {ligne.porte}
              </th>
              {CATEGORIES.map((categorie) => (
                <td
                  key={categorie}
                  className={`${CELLULE} chiffres ${
                    ligne.parCategorie[categorie] > 0 ? 'text-os' : 'text-legende'
                  }`}
                >
                  {ligne.parCategorie[categorie]}
                </td>
              ))}
              <td className={`${CELLULE} chiffres text-mastic`}>{ligne.total}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-arete">
            <th scope="row" className={`${CELLULE} legende font-normal text-legende`}>
              {portes.length} porte{portes.length > 1 ? 's' : ''}
            </th>
            {CATEGORIES.map((categorie) => (
              <td key={categorie} className={`${CELLULE} chiffres text-mastic`}>
                {portes.reduce((somme, l) => somme + l.parCategorie[categorie], 0)}
              </td>
            ))}
            <td className={`${CELLULE} chiffres text-os`}>{total}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/**
 * Les statuts d'une table, dans un ordre choisi plutôt qu'alphabétique, et
 * en affichant les zéros : un statut absent de la requête `group by` n'est
 * pas une ligne manquante, c'est un zéro — et un zéro sur « acceptées » dit
 * quelque chose qu'une ligne escamotée laisserait deviner.
 */
function ListeStatuts({
  lignes,
  ordre,
}: {
  lignes: { statut: string; total: number }[]
  ordre: [string, string][]
}) {
  const parStatut = new Map(lignes.map((l) => [l.statut, l.total]))
  return (
    <dl>
      {ordre.map(([statut, libelle]) => (
        <div
          key={statut}
          className="flex items-baseline justify-between gap-4 border-t border-arete/40 py-2 first:border-t-0 first:pt-0"
        >
          <dt className="text-mastic">{libelle}</dt>
          <dd className="chiffres text-os">{parStatut.get(statut) ?? 0}</dd>
        </div>
      ))}
    </dl>
  )
}

function unParam(valeur: string | string[] | undefined): string | null {
  if (typeof valeur === 'string') return valeur
  if (Array.isArray(valeur) && valeur.length > 0) return valeur[0]
  return null
}

/**
 * Comparaison en temps constant — même technique que
 * `lib/auth/session.ts#egalesEnTempsConstant` et que
 * `app/admin/actions.ts#secretValide`, dupliquée ici plutôt que partagée :
 * `actions.ts` est un module `'use server'`, dont Next.js exige que CHAQUE
 * export soit une fonction async utilisable comme Server Action — cette
 * fonction, synchrone et purement locale, n'a pas sa place parmi ces
 * exports, et le périmètre de fichiers de cette tâche ne permet pas
 * d'ajouter un module partagé pour cette seule vérification.
 */
function secretValide(fourni: string): boolean {
  const attendu = process.env.ADMIN_SECRET
  if (!attendu || !fourni) return false
  const a = Buffer.from(fourni)
  const b = Buffer.from(attendu)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
