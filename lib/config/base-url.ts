/**
 * L'URL publique du site, source unique des liens envoyés par email.
 *
 * **Pourquoi `BASE_URL` et non `NEXT_PUBLIC_BASE_URL`.** Le préfixe
 * `NEXT_PUBLIC_` fait remplacer la valeur *à la compilation*, pas à
 * l'exécution. Vérifié sur un build réel de ce projet : `localhost:3000`
 * apparaissait cinq fois dans `.next/server/chunks/`, dont le module qui
 * fabrique le lien de connexion. Définir la variable sur Vercel *après* le
 * premier déploiement laissait donc l'ancienne valeur gravée dans le
 * bundle, et le site envoyait des liens morts sans le moindre signe.
 *
 * Les trois usages sont côté serveur — zéro occurrence dans le bundle
 * client, vérifié. Le préfixe public n'apportait rien et ne portait que ce
 * piège.
 *
 * **Pourquoi ça lève au lieu de retomber sur une chaîne vide.** Les deux
 * anciens appels faisaient `?? ''`, produisant `/proposition/xxx` sans
 * origine : un lien relatif dans un email est un lien mort. Un tour qui
 * refuse de partir se voit tout de suite ; cinq cents emails inutilisables
 * ne se rattrapent pas. Le lien magique est de surcroît le SEUL moyen
 * d'entrer sur le site : personne ne peut signaler la panne autrement.
 */
const ERREUR =
  'BASE_URL n’est pas définie. Elle construit tous les liens envoyés par email ' +
  '(connexion, proposition, accord), et un lien sans origine est un lien mort. ' +
  'La renseigner dans l’environnement — par exemple https://ton-domaine.fr — ' +
  'puis relancer.'

/** Sans barre finale : évite les `//auth/verifier` selon la façon de la saisir. */
function normaliser(valeur: string): string {
  return valeur.replace(/\/+$/, '')
}

/**
 * L'URL publique, ou une exception. À appeler avant de fabriquer le
 * moindre lien destiné à être cliqué.
 */
export function baseUrl(): string {
  const valeur = process.env.BASE_URL
  if (!valeur) throw new Error(ERREUR)
  return normaliser(valeur)
}

/**
 * L'URL publique, ou `null`. Réservé aux métadonnées (`metadataBase`) :
 * une carte de partage sans image dégrade l'aperçu, elle n'empêche
 * personne d'entrer — et faire échouer le build pour ça bloquerait le
 * premier déploiement, celui-là même où l'on découvre la variable.
 */
export function baseUrlOptionnel(): string | null {
  const valeur = process.env.BASE_URL
  return valeur ? normaliser(valeur) : null
}
