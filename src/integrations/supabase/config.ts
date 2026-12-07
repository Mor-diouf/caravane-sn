// Projet Supabase de l'application (caravane / King Bus).
//
// L'adresse et la clé publique sont publiques par nature : elles sont
// envoyées au navigateur de chaque visiteur. On les fixe ici plutôt que de
// les lire dans les variables d'environnement, car l'intégration Supabase de
// Vercel injectait celles d'un ANCIEN projet (szuvx…) et faisait planter le site.
//
// Seule la clé SECRÈTE reste dans l'environnement (SUPABASE_SERVICE_ROLE_KEY),
// et elle doit appartenir à CE projet.
export const SUPABASE_PROJECT_REF = "bgywpaicfbtpnxxjwfpu";
export const SUPABASE_URL = `https://${SUPABASE_PROJECT_REF}.supabase.co`;
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_bCKoq7mskDyyreEBZEIVZQ_P8821EG1";
