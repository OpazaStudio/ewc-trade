/**
 * Enregistre une déclaration et réserve un lien de connexion.
 *
 * Aucune dépendance à Next (pas de `redirect()`, pas de `cookies()`) — même
 * raison que `lib/groups/service.ts` : c'est le chemin que TOUS les
 * utilisateurs empruntent, et il n'avait aucun test parce qu'il vivait dans
 * une Server Action qui se termine par un `redirect()`. Ici, il se teste
 * directement.
 *
 * Deux comportements corrigés au passage, tous deux vérifiés en lisant le
 * code puis en base :
 *
 * 1. **Une ligne non vérifiée retenait un siège pour toujours.** Le
 *    formulaire crée le participant AVANT la confirmation d'email, et
 *    `participants_siege_key` rend le siège unique. Quelqu'un qui se
 *    trompait de rang, n'ouvrait jamais le mail, puis re-déclarait
 *    correctement était bloqué par sa propre faute de frappe — et le
 *    message accusait quelqu'un d'autre : « déjà déclaré par quelqu'un
 *    d'autre ». Aucune interface ne permettait de nettoyer, seulement
 *    `psql`. Désormais une déclaration non vérifiée est **mise à jour** par
 *    la suivante venant de la même adresse.
 *
 * 2. **Rien ne limitait le nombre de liens envoyés.** Une Server Action non
 *    authentifiée qui expédie un email à l'adresse qu'on lui donne : de
 *    quoi inonder la boîte de n'importe qui et brûler le quota d'envoi.
 *
 * Une déclaration DÉJÀ vérifiée n'est jamais modifiée ici : le formulaire
 * sert aussi de connexion (il renvoie un lien), et une personne qui revient
 * ressaisit ses coordonnées de mémoire. Les appliquer déplacerait sa place
 * sur une frappe approximative — alors qu'elle peut être engagée dans un
 * groupe, un cycle ou un accord. Le changement de place après confirmation
 * est un cas d'assistance (adresse de contact sur `/mentions`), pas un
 * effet de bord du formulaire de connexion.
 */
import { and, eq, gte, sql } from 'drizzle-orm'
import { db, participants, magicTokens } from '@/lib/db'
import { genererToken, DUREE_TOKEN_MINUTES } from '@/lib/auth/tokens'
import type { ValeursDeclaration } from '@/app/declarer/valider'

export type ResultatDeclaration =
  /** `token` est en clair : à mettre dans le lien, jamais en base ni en journal. */
  | { ok: true; token: string }
  | { ok: false; erreur: string }

export const ERREUR_SIEGE_PRIS =
  'Ce siège est déjà déclaré par quelqu’un d’autre. Vérifie ta porte, ton rang et ta place.'

/**
 * Fenêtre et plafond de la limitation.
 *
 * Trois liens par quart d'heure : de quoi se tromper de boîte, ne pas
 * trouver le mail, réessayer — sans permettre d'inonder qui que ce soit. Un
 * lien vit 30 minutes (`DUREE_TOKEN_MINUTES`), donc celui qu'on a déjà reçu
 * est toujours valable quand on se heurte au plafond, et le message le dit.
 */
export const FENETRE_LIENS_MINUTES = 15
export const LIENS_MAX_PAR_FENETRE = 3

export const ERREUR_TROP_DE_LIENS =
  'Trop de liens demandés pour cette adresse ces dernières minutes. ' +
  'Le dernier lien reçu est toujours valable — vérifie ta boîte, y compris les indésirables.'

/**
 * Limitation par ADRESSE, et volontairement pas par IP.
 *
 * Stocker une adresse IP ouvrirait une catégorie de données personnelles
 * que `/mentions` ne déclare pas et que la collecte minimale annoncée
 * n'autorise pas (email, catégorie, porte, rang, place, pseudo — rien
 * d'autre). Le plafond par adresse couvre le vrai risque, inonder la boîte
 * de quelqu'un ; brûler le quota d'envoi demanderait des centaines
 * d'adresses distinctes, pour aucun gain.
 *
 * Aucun plafond global non plus : il se retournerait contre le site le soir
 * de l'annonce sur Discord, quand cent personnes déclarent en dix minutes.
 *
 * Se compte sur `magic_tokens`, déjà là : pas de table, pas de donnée
 * nouvelle.
 */
async function tropDeLiensRecents(email: string, maintenant: Date): Promise<boolean> {
  const depuis = new Date(maintenant.getTime() - FENETRE_LIENS_MINUTES * 60_000)
  const recents = await db.$count(
    magicTokens,
    and(eq(sql`lower(${magicTokens.email})`, email), gte(magicTokens.createdAt, depuis)),
  )
  return recents >= LIENS_MAX_PAR_FENETRE
}

/**
 * Le `SQLSTATE` d'une erreur Postgres, quelle que soit la couche qui l'a
 * enveloppée : `postgres.js` le pose sur `.code`, et Drizzle peut réemballer
 * l'erreur d'origine dans `.cause`.
 */
function codePostgres(erreur: unknown): string | null {
  for (let e = erreur, profondeur = 0; e && profondeur < 4; profondeur++) {
    const code = (e as { code?: unknown }).code
    if (typeof code === 'string') return code
    e = (e as { cause?: unknown }).cause
  }
  return null
}

export async function enregistrerDeclaration(
  v: ValeursDeclaration,
  maintenant: Date = new Date(),
): Promise<ResultatDeclaration> {
  const existant = await db.query.participants.findFirst({
    where: eq(sql`lower(${participants.email})`, v.email),
  })

  const coordonnees = {
    pseudo: v.pseudo,
    categorie: v.categorie,
    porte: v.porte,
    rang: v.rang,
    place: v.place,
    isFlexible: v.isFlexible,
  }

  try {
    if (!existant) {
      await db.insert(participants).values({ email: v.email, ...coordonnees })
    } else if (!existant.verifiedAt) {
      await db.update(participants).set(coordonnees).where(eq(participants.id, existant.id))
    }
    // Sinon : déjà vérifié, on ne touche à rien (voir le docblock).
  } catch (erreur) {
    // Uniquement `23505`, la violation d'unicité — c'est-à-dire
    // `participants_siege_key` : le siège appartient à quelqu'un d'autre.
    //
    // Attraper large ici (ce que faisait le code d'origine) annoncerait
    // « ce siège est déjà déclaré par quelqu'un d'autre » à une personne
    // dont le siège va très bien, pour peu que la base soit injoignable une
    // seconde. Sur le formulaire par lequel TOUT LE MONDE entre, c'est une
    // panne déguisée en conflit — indiagnosticable depuis les messages
    // qu'on reçoit. Le reste remonte tel quel.
    if (codePostgres(erreur) !== '23505') throw erreur
    return { ok: false, erreur: ERREUR_SIEGE_PRIS }
  }

  // Plafond vérifié APRÈS l'enregistrement : la déclaration doit aboutir
  // même quand on refuse d'envoyer un lien de plus. Sinon quelqu'un qui
  // corrige sa place trois fois de suite perdrait aussi sa correction.
  if (await tropDeLiensRecents(v.email, maintenant)) {
    return { ok: false, erreur: ERREUR_TROP_DE_LIENS }
  }

  const { token, hash } = genererToken()
  await db.insert(magicTokens).values({
    tokenHash: hash,
    email: v.email,
    // `createdAt` écrit explicitement plutôt que laissé au `defaultNow()` de
    // la base : c'est la colonne sur laquelle le plafond compte, et la
    // laisser à l'horloge du serveur Postgres pendant que le plafond
    // raisonne sur `maintenant` fait cohabiter deux horloges dans la même
    // fonction. La limite devenait alors invérifiable — constaté : le test
    // du plafond passait sans jamais rien plafonner.
    createdAt: maintenant,
    expiresAt: new Date(maintenant.getTime() + DUREE_TOKEN_MINUTES * 60_000),
  })

  return { ok: true, token }
}
