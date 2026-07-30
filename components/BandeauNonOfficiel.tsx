/**
 * Sérigraphie du châssis : la mention légale gravée sur l'appareil, pas une
 * bannière posée par-dessus.
 *
 * Rendue sans condition sur toutes les routes. PRODUCT.md la traite comme une
 * contrainte d'identité contraignante et non comme une mention décorative :
 * rien dans la conception ne doit laisser croire à une affiliation, et c'est
 * la première chose que le visiteur lit.
 */
export function BandeauNonOfficiel() {
  return (
    <div className="border-b border-arete/50 bg-chassis px-4 py-2.5 text-center">
      <p className="legende text-legende">
        Site non officiel, sans lien avec l’EWC, l’ESL ou l’Accor Arena
      </p>
    </div>
  )
}
