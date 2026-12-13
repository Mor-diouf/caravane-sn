import { createFileRoute } from "@tanstack/react-router";
import { ContactLine, LegalPage } from "@/components/LegalPage";
import { BRAND } from "@/lib/brand";

export const Route = createFileRoute("/conditions")({
  head: () => ({
    meta: [
      { title: `Conditions d'utilisation — ${BRAND.name}` },
      {
        name: "description",
        content: `Règles d'utilisation de l'application ${BRAND.name} et des gains voyageurs.`,
      },
    ],
  }),
  component: Conditions,
});

function Conditions() {
  return (
    <LegalPage title="Conditions d'utilisation" updated="13 décembre 2026">
      <p>
        En créant un compte ou en réservant un billet sur l'application {BRAND.name}, vous acceptez
        les règles ci-dessous.
      </p>

      <section>
        <h2>Votre compte</h2>
        <ul>
          <li>
            Les informations de votre compte doivent être exactes, en particulier votre numéro de
            téléphone.
          </li>
          <li>
            Vous êtes responsable de ce qui est fait avec votre compte. Ne partagez pas votre mot de
            passe.
          </li>
        </ul>
      </section>

      <section>
        <h2>Réservations et billets</h2>
        <ul>
          <li>
            Une réservation n'est confirmée qu'après la validation de votre paiement par{" "}
            {BRAND.name}. Votre billet avec son QR code apparaît alors dans « Mes billets ».
          </li>
          <li>Chaque billet est scanné une seule fois, à la montée dans le car.</li>
          <li>
            Vous pouvez acheter des billets pour d'autres voyageurs : indiquez alors leur nom.
          </li>
        </ul>
      </section>

      <section>
        <h2>Gains voyageurs</h2>
        <ul>
          <li>
            Chaque billet acheté dans l'application avec votre compte vous rapporte <b>100 F</b>,
            que le billet soit pour vous ou pour une autre personne. Les billets achetés au guichet
            ne rapportent pas de gains.
          </li>
          <li>
            Le gain est ajouté à votre compte lorsque le voyageur monte dans le car (billet scanné).
            Un billet annulé ou remboursé ne rapporte rien.
          </li>
          <li>
            Vous pouvez retirer vos gains par tranches de <b>500 F</b> (500 F, 1 000 F, 1 500 F…).{" "}
            {BRAND.name} vous envoie l'argent sur le numéro Wave que vous indiquez. Une seule
            demande de retrait peut être en cours à la fois.
          </li>
          <li>
            Chaque gain reste valable <b>12 mois</b> après avoir été obtenu. Passé ce délai, il
            expire.
          </li>
          <li>
            Les gains n'ont pas de valeur en dehors de l'application et ne peuvent pas être
            transférés à un autre compte.
          </li>
          <li>
            En cas de fraude ou d'abus (faux comptes, billets réservés sans intention de voyager…),{" "}
            {BRAND.name} peut refuser un retrait ou annuler les gains concernés.
          </li>
          <li>
            {BRAND.name} peut modifier ces règles. Les gains déjà obtenus restent acquis selon les
            règles en vigueur au moment où ils ont été gagnés.
          </li>
        </ul>
      </section>

      <section>
        <h2>Nous contacter</h2>
        <ContactLine />
      </section>
    </LegalPage>
  );
}
