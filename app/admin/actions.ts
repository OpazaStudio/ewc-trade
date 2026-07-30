'use server'

/**
 * Actions de la console `/admin`. Chaque action revérifie ELLE-MÊME
 * `ADMIN_SECRET` — jamais une confiance aveugle envers le rendu de la page
 * qui a affiché le formulaire (une Server Action reste un point d'entrée
 * appelable directement, indépendamment de ce qui l'a affichée).
 *
 * Pas de composant client dans cette tâche (périmètre de fichiers limité à
 * `page.tsx` + `actions.ts`) : chaque formulaire de `page.tsx` poste
 * directement vers une de ces actions (formulaires HTML ordinaires, aucun
 * JS requis), qui termine toujours par un `redirect()` vers `/admin` avec le
 * secret et un message de résultat en query — jamais `useActionState`, qui
 * exigerait un composant client. Le `redirect()` final se trouve
 * délibérément APRÈS tout `try/catch` (jamais dedans) : Next.js implémente
 * `redirect()` en lançant une exception interne, qu'un `catch` englobant
 * intercepterait par erreur s'il était appelé depuis l'intérieur du `try`.
 *
 * Aucune de ces actions ne renvoie jamais `erreur.message` au client : les
 * erreurs de `lib/rounds/run.ts`/`respond.ts` peuvent contenir un
 * identifiant de participant ou une place (voir leurs messages
 * d'incohérence). Le détail réel va dans les journaux serveur
 * (`console.error`) ; le message redirigé vers la page reste générique.
 */
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { timingSafeEqual } from 'node:crypto'
import { lancerTour } from '@/lib/rounds/run'
import { expirerPropositions } from '@/lib/rounds/respond'
import { envoyerRecaps } from '@/lib/rounds/recap'
import { DATE_RECAP, ROUNDS, type RoundLabel } from '@/lib/arena'

function secretValide(fourni: string): boolean {
  const attendu = process.env.ADMIN_SECRET
  if (!attendu || !fourni) return false
  const a = Buffer.from(fourni)
  const b = Buffer.from(attendu)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function estRoundLabel(valeur: string): valeur is RoundLabel {
  return ROUNDS.some((r) => r.label === valeur)
}

function versAdmin(secret: string, message: string): string {
  const params = new URLSearchParams({ secret, message })
  return `/admin?${params.toString()}`
}

const ERREUR_SECRET = 'Secret administrateur invalide.'

export async function lancerTourAdmin(formData: FormData): Promise<void> {
  const secret = String(formData.get('secret') ?? '')
  const label = String(formData.get('label') ?? '')

  if (!secretValide(secret)) redirect(versAdmin(secret, ERREUR_SECRET))
  if (!estRoundLabel(label)) redirect(versAdmin(secret, 'Tour inconnu.'))

  let message: string
  try {
    const resultat = await lancerTour(label)
    message = `Tour ${label} lancé : ${resultat.cycles} cycle(s), ${resultat.propositions} proposition(s).`
  } catch (erreur) {
    console.error(`[admin] échec du lancement du tour ${label} :`, erreur)
    message = `Le tour ${label} n'a pas pu être lancé — voir les journaux serveur.`
  }

  revalidatePath('/admin')
  redirect(versAdmin(secret, message))
}

export async function expirerPropositionsAdmin(formData: FormData): Promise<void> {
  const secret = String(formData.get('secret') ?? '')
  if (!secretValide(secret)) redirect(versAdmin(secret, ERREUR_SECRET))

  let message: string
  try {
    const nb = await expirerPropositions()
    message = `${nb} proposition(s) expirée(s).`
  } catch (erreur) {
    console.error('[admin] échec de l’expiration des propositions :', erreur)
    message = 'L’expiration a échoué — voir les journaux serveur.'
  }

  revalidatePath('/admin')
  redirect(versAdmin(secret, message))
}

/**
 * Même garde de date que `app/api/cron/recap/route.ts` (`>= DATE_RECAP`),
 * dupliquée ici plutôt que factorisée : un déclenchement manuel ne doit pas
 * pouvoir contourner la raison d'être de cette garde (annoncer une place
 * avant que le tour J-3 ait pu raisonnablement se dérouler), et le
 * périmètre de fichiers de cette tâche ne permet pas d'ajouter un module
 * partagé pour cette seule vérification.
 *
 * `envoyerRecaps` protège elle-même contre un second envoi réel (verrou
 * consultatif + trace durable dans `recap_envois`, voir son docblock) : un
 * double clic sur le bouton de confirmation, ou deux administrateurs qui
 * déclenchent au même instant, ne renvoient jamais le récap une seconde
 * fois. `resultat.dejaEnvoye` distingue les deux issues pour que le message
 * affiché soit honnête plutôt qu'ambigu — jamais une erreur, jamais un
 * compte à zéro qui laisserait croire à un problème.
 */
export async function declencherRecapAdmin(formData: FormData): Promise<void> {
  const secret = String(formData.get('secret') ?? '')
  if (!secretValide(secret)) redirect(versAdmin(secret, ERREUR_SECRET))

  const maintenant = new Date()
  const seuil = new Date(`${DATE_RECAP}T00:00:00Z`)
  if (maintenant < seuil) {
    redirect(versAdmin(secret, `Le récap n'est autorisé qu'à partir du ${DATE_RECAP}.`))
  }

  let message: string
  try {
    const resultat = await envoyerRecaps(maintenant)
    if (resultat.dejaEnvoye) {
      message = resultat.envoyes > 0 || resultat.ignores > 0
        ? `Récap déjà envoyé précédemment : ${resultat.envoyes} récap(s) envoyé(s), ` +
          `${resultat.ignores} ignoré(s) lors de ce premier envoi. Rien de nouveau n'est parti.`
        : 'Un envoi du récap est déjà en cours (déclenché ailleurs à l’instant) : ' +
          'rien de nouveau n’est parti depuis cette console.'
    } else {
      message = `Récap envoyé : ${resultat.envoyes} récap(s) envoyé(s), ${resultat.ignores} ignoré(s).`
    }
  } catch (erreur) {
    console.error('[admin] échec de l’envoi des récaps :', erreur)
    message = 'L’envoi des récaps a échoué — voir les journaux serveur.'
  }

  revalidatePath('/admin')
  redirect(versAdmin(secret, message))
}
