import { ImageResponse } from 'next/og'
import { DATE_EVENEMENT } from '@/lib/arena'

/**
 * La carte de partage. Ce n'est pas une décoration : la distribution du site
 * passe par Discord et un subreddit, donc pour la plupart des gens cette
 * image EST le premier contact avec le produit — avant la page d'accueil.
 *
 * Trois choses qu'elle doit dire, dans cet ordre :
 *   1. que le site n'est pas officiel — c'est la règle du produit, et une
 *      carte qui circule sans cette mention circule sans elle partout ;
 *   2. de quel événement il s'agit ;
 *   3. que rien de valeur ne transite, l'argument de confiance central.
 *
 * Rendue avec la police par défaut d'`ImageResponse` (Geist, fournie par
 * `next/og`) et non avec l'Azeret Mono du site : `next/font/google` ne
 * dépose qu'un `.woff2` au nom haché dans le dossier de build, que Satori
 * n'accepte pas et dont le chemin n'est pas stable. Embarquer un fichier de
 * police pour cette seule image ne le valait pas — la carte tient sur
 * l'échelle, la palette et la mise en page, pas sur son dessin de lettres.
 *
 * Aucune imagerie d'arène ni logo tiers, ici comme ailleurs.
 */
export const alt =
  'Se regrouper — finale CS2 à l’Esports World Cup, 23 août 2026, Accor Arena. ' +
  'Site non officiel. Aucun billet ne transite.'

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const CHASSIS = '#16181a'
const CHARBON = '#1b1d20'
const ARETE = '#4d5157'
const OS = '#e6e2da'
const MASTIC = '#b9b4a6'
const LEGENDE = '#979284'
const AMBRE = '#ffb000'

function dateLongue(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  }).format(new Date(`${iso}T12:00:00Z`))
}

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: CHASSIS,
          padding: '56px 64px',
          color: OS,
        }}
      >
        {/* Le bandeau du site, repris tel quel : c'est la mention qui doit
            voyager avec l'image, pas seulement vivre sur la page. */}
        <div
          style={{
            display: 'flex',
            fontSize: 22,
            letterSpacing: 4,
            color: LEGENDE,
            textTransform: 'uppercase',
          }}
        >
          Site non officiel, sans lien avec l’EWC, l’ESL ou l’Accor Arena
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 96, lineHeight: 1.05, color: OS }}>
            Se regrouper
          </div>
          <div style={{ display: 'flex', marginTop: 18, fontSize: 40, color: MASTIC }}>
            Finale CS2 — vous n’êtes pas assis ensemble
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          {/* L'afficheur encastré du système, transposé : creux sombre,
              valeur en ambre. La seule ambre de l'image, comme sur le site. */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              background: CHARBON,
              border: `1px solid ${ARETE}`,
              borderRadius: 2,
              padding: '18px 26px',
            }}
          >
            <div style={{ display: 'flex', fontSize: 20, letterSpacing: 3, color: LEGENDE }}>
              ACCOR ARENA, PARIS
            </div>
            <div style={{ display: 'flex', marginTop: 8, fontSize: 44, color: AMBRE }}>
              {dateLongue(DATE_EVENEMENT)}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              fontSize: 26,
              color: MASTIC,
            }}
          >
            <div style={{ display: 'flex' }}>On échange les places,</div>
            <div style={{ display: 'flex' }}>aucun billet ne transite.</div>
          </div>
        </div>
      </div>
    ),
    size,
  )
}
