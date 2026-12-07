import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Lock, ShieldAlert } from "lucide-react";
import { OrgShell } from "@/components/organizer/OrgShell";
import { permissionForPath } from "@/components/organizer/nav";
import { KingBusWordmark } from "@/components/KingBusWordmark";
import { accessQuery } from "@/lib/dash-queries";
import { can, PERMISSION_LABELS, ROLE_LABELS } from "@/lib/staff-roles";

export const Route = createFileRoute("/_authenticated/organizer")({
  component: OrganizerLayout,
});

function Notice({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action: ReactNode }) {
  return (
    <div className="max-w-md rounded-[24px] bg-white p-8 text-center shadow-[0_10px_30px_rgba(14,15,19,0.08)]">
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-kb-ink text-kb-yellow">{icon}</span>
      <h1 className="mt-4 text-lg font-extrabold tracking-tight text-[#121317]">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-[#5B6070]">{children}</p>
      <div className="mt-6">{action}</div>
    </div>
  );
}

const yellowButton =
  "inline-flex h-11 items-center justify-center rounded-[14px] bg-kb-yellow px-5 text-sm font-extrabold text-kb-ink";

function FullPage({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-kb-ink p-6">
      <div className="flex flex-col items-center gap-8">
        <span className="text-[30px]">
          <KingBusWordmark />
        </span>
        {children}
      </div>
    </div>
  );
}

function OrganizerLayout() {
  const { data, isLoading } = useQuery(accessQuery());
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-kb-ink text-sm font-semibold text-kb-mute">
        Chargement de l'espace King-Bus…
      </div>
    );
  }

  const role = data?.staffRole ?? null;

  if (!role) {
    return (
      <FullPage>
        <Notice
          icon={<ShieldAlert className="size-6" />}
          title="Espace réservé à l'équipe King-Bus"
          action={
            <Link to="/" className={yellowButton}>
              Retour à l'accueil
            </Link>
          }
        >
          Cet espace sert à la direction, aux chefs d'agence, aux contrôleurs et à la comptabilité. Si vous faites
          partie de l'équipe, demandez à la direction de vous ajouter depuis la page « Équipe ».
        </Notice>
      </FullPage>
    );
  }

  const needed = permissionForPath(pathname);
  const denied = needed !== null && !can(role, needed);

  return (
    <OrgShell>
      {denied ? (
        <div className="grid min-h-[60vh] place-items-center">
          <Notice
            icon={<Lock className="size-6" />}
            title="Accès réservé"
            action={
              <Link to="/organizer/dashboard" className={yellowButton}>
                Retour à Aujourd'hui
              </Link>
            }
          >
            Votre rôle « {ROLE_LABELS[role]} » ne permet pas de {PERMISSION_LABELS[needed]}. Adressez-vous à la
            direction si vous en avez besoin.
          </Notice>
        </div>
      ) : (
        <Outlet />
      )}
    </OrgShell>
  );
}
