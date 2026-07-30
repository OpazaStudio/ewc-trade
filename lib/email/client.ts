/**
 * Isole l'envoi réel du reste du code. Le fournisseur est Brevo, via son API
 * transactionnelle en HTTP direct : pas de SDK, donc pas de dépendance
 * supplémentaire, et un appel qui passe par `fetch` — ce que le filet de
 * `tests/setup/interdire-envoi-reseau.ts` sait intercepter.
 *
 * Deux gardes indépendantes empêchent un envoi involontaire :
 *
 * 1. L'environnement de test, détecté explicitement. Ne jamais compter sur
 *    l'absence de clé pour cela : `vitest.config.ts` charge `dotenv/config`,
 *    donc dès qu'une clé existe dans `.env`, les tests deviennent des
 *    expéditeurs réels. C'est arrivé avec le fournisseur précédent — quota
 *    épuisé et rebonds en série sur un domaine d'expédition tout neuf.
 * 2. L'absence de clé, qui garde le mode « journalise sans expédier »,
 *    commode en développement.
 *
 * Les templates (`./templates/*`) restent des fonctions pures qui ne
 * connaissent pas cette fonction : elles renvoient `{ sujet, html }`, à
 * charge de l'appelant de les passer ici.
 */

const ENDPOINT = 'https://api.brevo.com/v3/smtp/email'

/** Nom affiché à côté de l'adresse dans la boîte de réception du destinataire. */
const NOM_EXPEDITEUR_DEFAUT = 'Se regrouper — finale CS2'

/** Vrai sous Vitest, sous `NODE_ENV=test`, ou si l'envoi est coupé à la main. */
export function envoiDesactive(): boolean {
  return (
    Boolean(process.env.VITEST) ||
    process.env.NODE_ENV === 'test' ||
    process.env.EMAIL_DISABLED === '1'
  )
}

export async function envoyer(to: string, sujet: string, html: string): Promise<void> {
  if (envoiDesactive()) {
    console.log(`[email] envoi désactivé (test) : rien n’est parti vers ${to} — "${sujet}"`)
    return
  }

  const apiKey = process.env.BREVO_API_KEY
  if (!apiKey) {
    console.log(`[email] BREVO_API_KEY absent : envoi ignoré (destinataire=${to}, sujet="${sujet}")`)
    return
  }

  const from = process.env.EMAIL_FROM
  if (!from) {
    throw new Error(
      'EMAIL_FROM manquant : impossible d’envoyer un email réel sans adresse d’expéditeur.',
    )
  }

  const reponse = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { email: from, name: process.env.EMAIL_FROM_NAME || NOM_EXPEDITEUR_DEFAUT },
      to: [{ email: to }],
      subject: sujet,
      htmlContent: html,
    }),
  })

  if (!reponse.ok) {
    // Brevo répond 201 en cas de succès. Le corps porte le détail utile
    // (domaine non vérifié, quota dépassé, clé invalide) : on le journalise
    // tel quel, tronqué, plutôt qu'un simple code numérique.
    const detail = await reponse.text().catch(() => '')
    console.error(
      `[email] échec d’envoi à ${to} — HTTP ${reponse.status} : ${detail.slice(0, 300)}`,
    )
  }
}
