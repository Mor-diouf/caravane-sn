import { createFileRoute } from "@tanstack/react-router";
import { ContactLine, LegalPage } from "@/components/LegalPage";
import { BRAND } from "@/lib/brand";

export const Route = createFileRoute("/confidentialite")({
  head: () => ({
    meta: [
      { title: `Confidentialité — ${BRAND.name}` },
      {
        name: "description",
        content: `Comment ${BRAND.name} utilise et protège vos données personnelles.`,
      },
    ],
  }),
  component: Confidentialite,
});

function Confidentialite() {
  return (
    <LegalPage title="Politique de confidentialité" updated="13 décembre 2026">
      <p>
        Cette page explique quelles informations {BRAND.name} recueille quand vous utilisez
        l'application, à quoi elles servent et comment vous pouvez les faire modifier ou supprimer.
      </p>

      <section>
        <h2>Les informations que nous recueillons</h2>
        <ul>
          <li>
            <b>Votre compte</b> : nom, adresse e-mail, numéro de téléphone, photo de profil et, si
            vous le renseignez, votre université et votre numéro étudiant.
          </li>
          <li>
            <b>Connexion avec Google</b> : si vous choisissez « Continuer avec Google », Google nous
            transmet seulement votre nom, votre adresse e-mail et votre photo de profil. Nous
            n'avons accès ni à votre mot de passe Google, ni à vos e-mails, ni à vos contacts, ni à
            vos fichiers.
          </li>
          <li>
            <b>Vos voyages</b> : réservations, nom des passagers, sièges, point de montée, billets
            et leur scan à l'embarquement.
          </li>
          <li>
            <b>Vos paiements</b> : moyen de paiement (Wave, Orange Money, espèces), montant et
            numéro du payeur. Nous ne conservons aucun code secret de paiement.
          </li>
          <li>
            <b>Vos gains</b> : gains obtenus par billet et demandes de retrait, avec le numéro Wave
            qui reçoit l'argent.
          </li>
        </ul>
      </section>

      <section>
        <h2>À quoi elles servent</h2>
        <ul>
          <li>Créer votre compte et vous permettre de vous connecter.</li>
          <li>
            Réserver vos places, émettre vos billets et vérifier les billets à l'embarquement.
          </li>
          <li>
            Confirmer vos paiements et calculer vos gains, puis vous envoyer vos retraits sur Wave.
          </li>
          <li>Vous contacter au sujet de vos voyages (changement d'horaire, annulation).</li>
        </ul>
        <p className="mt-2">
          Nous ne vendons pas vos données et nous ne les utilisons pas pour de la publicité.
        </p>
      </section>

      <section>
        <h2>Qui y a accès</h2>
        <ul>
          <li>
            L'équipe {BRAND.name}, selon son rôle : la direction, les chefs d'agence, les
            contrôleurs (liste des voyageurs d'un départ) et la comptabilité (paiements et
            retraits).
          </li>
          <li>
            Nos prestataires techniques, uniquement pour faire fonctionner le service : Supabase
            (base de données et connexion), Vercel (hébergement du site) et Google (si vous vous
            connectez avec Google).
          </li>
        </ul>
      </section>

      <section>
        <h2>Combien de temps nous les gardons</h2>
        <p>
          Vos informations sont conservées tant que votre compte existe. Les gains non utilisés
          expirent 12 mois après avoir été obtenus. Les traces des paiements peuvent être gardées
          plus longtemps lorsque la loi l'exige.
        </p>
      </section>

      <section>
        <h2>Vos droits</h2>
        <p>
          Vous pouvez modifier vos informations à tout moment dans « Mon compte ». Vous pouvez aussi
          demander une copie de vos données ou la suppression de votre compte en nous contactant.
          Conformément à la loi sénégalaise n° 2008-12 sur la protection des données à caractère
          personnel, vous pouvez également vous adresser à la Commission de protection des données
          personnelles (CDP).
        </p>
      </section>

      <section>
        <h2>Nous contacter</h2>
        <ContactLine />
      </section>
    </LegalPage>
  );
}
