import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BusConfigurator } from "@/features/bus-configurator/BusConfigurator";

export const Route = createFileRoute("/_authenticated/organizer/studio")({
  head: () => ({
    meta: [{ title: "Studio Bus — KING-BUS" }],
  }),
  component: StudioPage,
});

/** Studio KING-BUS hors d'un voyage : dessiner et ranger les modèles de bus de l'équipe. */
function StudioPage() {
  const navigate = useNavigate();
  return <BusConfigurator onClose={() => navigate({ to: "/organizer/caravans" })} />;
}
