/**
 * Formate le temps restant avant l'expiration d'une proposition. Fonction
 * pure : jamais d'horloge interne, `maintenant` est toujours fourni par
 * l'appelant — comme `expirerPropositions` dans `lib/rounds/respond.ts`.
 *
 * Utilisé par `/proposition/[id]` (délai de la proposition affichée) et par
 * `/moi` (délai de chaque proposition en attente listée).
 */
export function formaterTempsRestant(expiresAt: Date, maintenant: Date): string {
  const ms = expiresAt.getTime() - maintenant.getTime()
  if (ms <= 0) return 'Le délai pour répondre est dépassé.'

  const minutesTotal = Math.floor(ms / 60_000)
  const jours = Math.floor(minutesTotal / (60 * 24))
  const heures = Math.floor((minutesTotal % (60 * 24)) / 60)
  const minutes = minutesTotal % 60

  if (jours > 0) {
    const suffixe = heures > 0 ? ` et ${accorder(heures, 'heure')}` : ''
    return `Il te reste ${accorder(jours, 'jour')}${suffixe} pour répondre.`
  }
  if (heures > 0) {
    const suffixe = minutes > 0 ? ` et ${accorder(minutes, 'minute')}` : ''
    return `Il te reste ${accorder(heures, 'heure')}${suffixe} pour répondre.`
  }
  if (minutes > 0) {
    return `Il te reste ${accorder(minutes, 'minute')} pour répondre.`
  }
  return "Il te reste moins d'une minute pour répondre."
}

function accorder(n: number, mot: string): string {
  return `${n} ${mot}${n > 1 ? 's' : ''}`
}

/**
 * La même échéance, réduite à une valeur d'afficheur : `1 j 06 h`, `06 h 40`,
 * `12 min`. Deux chiffres partout où c'est une sous-unité, pour que la valeur
 * ne change jamais de largeur en descendant — un compte à rebours qui se
 * décale à chaque minute donne l'impression que l'écran vacille.
 *
 * Distincte de `formaterTempsRestant`, qui reste la phrase complète : un écran
 * d'instrument affiche une valeur, pas une phrase. Les deux coexistent parce
 * qu'ils répondent à deux questions différentes — « combien » et « qu'est-ce
 * que ça veut dire ». L'afficheur porte la première, sa ligne de détail la
 * seconde.
 */
export function valeurTempsRestant(expiresAt: Date, maintenant: Date): string {
  const ms = expiresAt.getTime() - maintenant.getTime()
  if (ms <= 0) return 'Délai dépassé'

  const minutesTotal = Math.floor(ms / 60_000)
  const jours = Math.floor(minutesTotal / (60 * 24))
  const heures = Math.floor((minutesTotal % (60 * 24)) / 60)
  const minutes = minutesTotal % 60
  const deuxChiffres = (n: number) => String(n).padStart(2, '0')

  if (jours > 0) return `${jours} j ${deuxChiffres(heures)} h`
  if (heures > 0) return `${heures} h ${deuxChiffres(minutes)}`
  if (minutes > 0) return `${minutes} min`
  return 'moins d’1 min'
}
