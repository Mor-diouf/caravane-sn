/**
 * Identité de la compagnie : nom, logo, slogan, contact.
 * Pour installer l'application chez une autre compagnie, on change ce fichier
 * (et les couleurs --color-kb-* dans src/styles.css).
 */
export const BRAND = {
  name: "KING-BUS",
  edition: "2.0",
  tagline: "Confort et Sécurité",
  slogan: "Voyagez avec confort, voyagez avec classe",
  logo: "/images/king-bus/logo.jpg",
  heroImage: "/images/king-bus/hero.jpg",
  /** Photo des cartes de départ : la photo de l'accueil recadrée sur le car (480 px). */
  cardImage: "/images/king-bus/bus-carte.jpg",
  phoneDisplay: "78 188 01 02",
  whatsapp: "221781880102",
  /**
   * ID client OAuth Google de type « Application Web » (Google Cloud > Clients),
   * le même que dans Supabase. Public, ce n'est pas le code secret. Sert à la
   * connexion Google dans l'application Android ; vide = bouton masqué dans l'app.
   */
  googleWebClientId: "946475540356-o2vblvcm13c6mu61qm7m5b2jpjp1h9j6.apps.googleusercontent.com",
} as const;
