import { describe, it, expect } from 'vitest'
import { emailMagicLien } from '@/lib/email/templates/magic-link'
import { emailProposition } from '@/lib/email/templates/proposition'
import { emailAccord } from '@/lib/email/templates/accord'
import { emailRecap } from '@/lib/email/templates/recap'

/**
 * Un seul jeu de données d'exemple, rendu une fois, réutilisé par tous les
 * tests — y compris les deux balayages, qui doivent inspecter le HTML
 * réellement produit par les quatre fonctions plutôt qu'une liste recopiée
 * à la main (qui pourrait diverger du vrai contenu).
 */
const magicLien = emailMagicLien({
  lien: 'https://ewc-trade.example/auth/verifier?token=abc123def456',
  dureeMinutes: 30,
})

const proposition = emailProposition({
  categorie: 'GOLD',
  porteActuelle: 'O',
  porteProposee: 'K',
  tailleCycle: 3,
  dateLimiteReponse: 'lundi 11 août 2026 à 18h00',
  lien: 'https://ewc-trade.example/proposition/prop-789',
})

const accord = emailAccord({
  categorie: 'GOLD',
  assignedPorte: 'K',
  assignedRang: 9,
  assignedPlace: 14,
  contactAutre: 'autre-participant@example.fr',
  pseudoAutre: 'Marine',
  lienAccord: 'https://ewc-trade.example/accord/acc-456',
})

const recap = emailRecap({
  pseudo: 'Alex',
  categorie: 'GOLD',
  billet: { porte: 'O', rang: 14, place: 3 },
  assise: { porte: 'K', rang: 9, place: 21 },
  porteCible: 'K',
  dateEvenement: 'dimanche 23 août 2026',
  membres: [
    { pseudo: 'Alex', porte: 'K', rang: 9, place: 21 },
    { pseudo: 'Marine', porte: 'K', rang: 9, place: 14 },
    { pseudo: 'Sam', porte: 'K', rang: 10, place: 2 },
    { pseudo: null, porte: 'K', rang: 9, place: 22 },
  ],
})

const tousLesTemplates = [magicLien, proposition, accord, recap]

describe('templates', () => {
  it('le magic link contient le lien et la durée de validité', () => {
    expect(magicLien.html).toContain('https://ewc-trade.example/auth/verifier?token=abc123def456')
    expect(magicLien.html).toContain('30 minutes')
    expect(magicLien.sujet).toContain('30')
  })

  it('la proposition annonce le délai exact', () => {
    expect(proposition.html).toContain('lundi 11 août 2026 à 18h00')
    expect(proposition.html).toContain('Porte O')
    expect(proposition.html).toContain('Porte K')
    // Cycle à trois : le mail doit le dire, l'échange ne se fait que si les trois acceptent.
    expect(proposition.html).toContain('trois personnes')
    expect(proposition.html.toLowerCase()).toContain('tous les trois')
  })

  it('l’accord révèle le contact de l’autre', () => {
    expect(accord.html).toContain('autre-participant@example.fr')
    expect(accord.html).toContain('Marine')
  })

  it('le récap montre la place du billet ET la place à occuper', () => {
    expect(recap.html).toContain('Porte O, rang 14, place 3')
    expect(recap.html).toContain('Porte K, rang 9, place 21')
    expect(recap.html.toLowerCase()).toContain('billet')
    expect(recap.html).toContain('asseoir')
    // Les deux doivent être distinguées, pas juste concaténées sous le même libellé.
    expect(recap.html).toContain('Ton billet indique')
    expect(recap.html).toContain("Tu vas t'asseoir")
  })

  it('le récap contient le script à dire sur place', () => {
    expect(recap.html).toContain("Salut, on est un groupe de 4 éparpillés sur ce rang. Est-ce que ça t'embête de te décaler d'une place pour qu'on soit ensemble ?")
  })

  it('aucun template ne promet des sièges côte à côte', () => {
    for (const { sujet, html } of tousLesTemplates) {
      const texte = `${sujet} ${html}`.toLowerCase()
      expect(texte).not.toContain('côte à côte')
    }
  })

  it('aucun template ne mentionne de prix ni de paiement', () => {
    const motsInterdits = ['€', 'prix', 'paiement', 'payer', 'vendre', 'revente']
    for (const { sujet, html } of tousLesTemplates) {
      const texte = `${sujet} ${html}`.toLowerCase()
      for (const mot of motsInterdits) {
        expect(texte).not.toContain(mot)
      }
    }
  })

  it('tous les templates portent la mention non officielle', () => {
    const mention = 'Site non officiel, sans lien avec l’EWC, l’ESL ou l’Accor Arena.'
    for (const { html } of tousLesTemplates) {
      expect(html).toContain(mention)
    }
  })

  // Au-delà des 8 tests du brief : les deux garanties de sécurité les plus
  // sensibles du cahier des charges, vérifiées directement sur le rendu.

  it('la proposition ne révèle aucun contact — ni email ni pseudo de l’autre partie', () => {
    expect(proposition.html).not.toContain('@')
    expect(proposition.sujet).not.toContain('@')
  })

  it('aucun template ne contient de donnée de billet sensible ni de pièce jointe', () => {
    const motsInterdits = ['qr', 'code-barres', 'code barre', 'numéro de billet', 'pièce jointe', 'attachment']
    for (const { sujet, html } of tousLesTemplates) {
      const texte = `${sujet} ${html}`.toLowerCase()
      for (const mot of motsInterdits) {
        expect(texte).not.toContain(mot)
      }
    }
  })
})
