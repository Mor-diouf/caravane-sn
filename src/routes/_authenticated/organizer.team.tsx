import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Crown, UserPlus, UsersRound, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar, EmptyState, PageHeader, Panel } from "@/components/organizer/ui";
import { orgTeamQuery } from "@/lib/dash-queries";
import { organizerAddMember, organizerRemoveMember, organizerSetMemberRole } from "@/lib/organizer.functions";
import { initialsOf } from "@/lib/dash-shared";
import {
  PERMISSION_LABELS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  type Permission,
  type StaffRole,
} from "@/lib/staff-roles";
import { cn } from "@/lib/utils";
import { ChoicePicker } from "@/components/ChoicePicker";

const ROLE_SHORT: Record<StaffRole, string> = {
  direction: "Dir.",
  agence: "Agence",
  controleur: "Contr.",
  comptable: "Compta.",
};

export const Route = createFileRoute("/_authenticated/organizer/team")({
  head: () => ({ meta: [{ title: "Équipe — Espace King-Bus" }] }),
  component: TeamPage,
});

const ROLES: StaffRole[] = ["direction", "agence", "controleur", "comptable"];
const PERMISSIONS: Permission[] = ["departures", "bookings", "guichet", "passengers", "scan", "finance", "reviews", "team", "settings"];

const field =
  "h-11 w-full rounded-[12px] border border-[#E3E5EA] bg-white px-3 text-sm font-semibold text-[#121317] outline-none focus:border-kb-ink";

function TeamPage() {
  const queryClient = useQueryClient();
  const { data: team, isLoading } = useQuery(orgTeamQuery());
  const addFn = useServerFn(organizerAddMember);
  const removeFn = useServerFn(organizerRemoveMember);
  const setRoleFn = useServerFn(organizerSetMemberRole);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("controleur");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["organizer", "team"] });

  const addMutation = useMutation({
    mutationFn: (data: { email: string; role: StaffRole }) => addFn({ data }),
    onSuccess: () => {
      refresh();
      toast.success(`Ajouté à l'équipe comme ${ROLE_LABELS[role]}`);
      setEmail("");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const roleMutation = useMutation({
    mutationFn: (data: { memberId: string; role: StaffRole }) => setRoleFn({ data }),
    onSuccess: (_r, v) => {
      refresh();
      toast.success(`Rôle changé : ${ROLE_LABELS[v.role]}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const removeMutation = useMutation({
    mutationFn: (data: { memberId: string }) => removeFn({ data }),
    onSuccess: () => {
      refresh();
      setConfirmRemove(null);
      toast.success("Membre retiré de l'équipe");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const members = team ?? [];
  const counts = ROLES.map((r) => ({ role: r, n: members.filter((m) => m.role === r).length }));

  return (
    <>
      <PageHeader
        title="Équipe"
        subtitle="Chaque membre se connecte avec son propre compte King-Bus et ne voit que ce que son rôle permet."
      />

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {counts.map(({ role: r, n }) => (
          <div key={r} className="min-w-0 rounded-[18px] bg-white p-3 sm:p-4 shadow-[0_1px_3px_rgba(14,15,19,0.06)]">
            <p className="truncate text-[10px] font-bold uppercase tracking-[0.12em] text-[#5B6070] sm:text-[11px]">{ROLE_LABELS[r]}</p>
            <p className="mt-1 text-2xl font-black text-[#121317]">{isLoading ? "…" : n}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Membres" description={`${members.length} personne${members.length > 1 ? "s" : ""}`} bodyClassName="p-0">
          {isLoading ? (
            <p className="py-10 text-center text-sm text-[#5B6070]">Chargement de l'équipe…</p>
          ) : members.length === 0 ? (
            <EmptyState icon={UsersRound} message="Personne dans l'équipe pour le moment." />
          ) : (
            <ul className="divide-y divide-[#EEF0F3]">
              {members.map((m) => {
                const locked = m.isOwner || m.isMe;
                return (
                  <li key={m.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar initials={initialsOf(m.name)} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-extrabold text-[#121317]">
                        {m.name}
                        {m.isOwner && <Crown className="size-3.5 text-kb-yellow" aria-label="Propriétaire" />}
                        {m.isMe && <span className="text-[11px] font-semibold text-[#5B6070]">(vous)</span>}
                      </p>
                      <p className="truncate text-xs text-[#5B6070]">
                        {m.email}
                        {m.phone && ` · ${m.phone}`}
                      </p>
                    </div>
                    </div>

                    <div className="flex items-center gap-3 sm:shrink-0">
                    {locked || !m.role ? (
                      <span className="rounded-full bg-kb-ink px-3 py-1 text-[11px] font-extrabold text-kb-yellow">
                        {m.role ? ROLE_LABELS[m.role] : "Sans rôle"}
                      </span>
                    ) : (
                      <ChoicePicker
                        aria-label={`Rôle de ${m.name}`}
                        value={m.role}
                        disabled={roleMutation.isPending}
                        onChange={(r) => r !== m.role && roleMutation.mutate({ memberId: m.id, role: r })}
                        title={`Rôle de ${m.name}`}
                        description="Ce que la personne peut voir et faire dans l'espace."
                        align="end"
                        options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r], hint: ROLE_DESCRIPTIONS[r] }))}
                        className="h-10 flex-1 rounded-full px-3.5 text-xs font-extrabold sm:h-9 sm:w-44 sm:flex-none"
                      />
                    )}

                    {!locked &&
                      (confirmRemove === m.id ? (
                        <span className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={removeMutation.isPending}
                            onClick={() => removeMutation.mutate({ memberId: m.id })}
                            className="h-9 rounded-full bg-danger px-3 text-xs font-extrabold text-white"
                          >
                            Retirer
                          </button>
                          <button
                            type="button"
                            aria-label="Annuler"
                            onClick={() => setConfirmRemove(null)}
                            className="grid size-9 place-items-center rounded-full bg-[#F3F4F6] text-[#5B6070]"
                          >
                            <X className="size-4" />
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemove(m.id)}
                          className="h-10 px-2 text-xs font-bold text-danger hover:underline sm:h-auto"
                        >
                          Retirer
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Ajouter un membre" description="La personne doit déjà avoir un compte dans l'application King-Bus.">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!email.trim()) return;
              addMutation.mutate({ email, role });
            }}
          >
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-[#5B6070]">E-mail de son compte</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="prenom.nom@gmail.com"
                maxLength={255}
                className={field}
              />
            </label>
            <fieldset>
              <legend className="mb-1.5 block text-xs font-bold text-[#5B6070]">Rôle</legend>
              <div className="space-y-2">
                {ROLES.map((r) => (
                  <label
                    key={r}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-[14px] border p-3 transition-colors",
                      role === r ? "border-kb-ink bg-kb-ink text-white" : "border-[#E3E5EA] bg-white",
                    )}
                  >
                    <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
                    <span
                      className={cn(
                        "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2",
                        role === r ? "border-kb-yellow bg-kb-yellow" : "border-[#C9CDD6]",
                      )}
                    />
                    <span>
                      <span className="block text-sm font-extrabold">{ROLE_LABELS[r]}</span>
                      <span className={cn("block text-xs", role === r ? "text-white/65" : "text-[#5B6070]")}>
                        {ROLE_DESCRIPTIONS[r]}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <button
              type="submit"
              disabled={addMutation.isPending}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-kb-yellow text-sm font-extrabold text-kb-ink disabled:opacity-60"
            >
              <UserPlus className="size-4" /> {addMutation.isPending ? "Ajout…" : "Ajouter à l'équipe"}
            </button>
          </form>
        </Panel>
      </div>

      <div className="mt-4">
        <Panel title="Qui peut faire quoi" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#EEF0F3] text-left text-[11px] uppercase tracking-wide text-[#5B6070]">
                  <th className="px-4 py-3 font-bold sm:px-5">Action</th>
                  {ROLES.map((r) => (
                    <th key={r} className="px-1 py-3 text-center text-[10px] font-bold sm:px-3 sm:text-[11px]">
                      <span className="sm:hidden">{ROLE_SHORT[r]}</span>
                      <span className="hidden sm:inline">{ROLE_LABELS[r]}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0F3]">
                {PERMISSIONS.map((p) => (
                  <tr key={p}>
                    <td className="px-4 py-2.5 font-semibold text-[#121317] first-letter:uppercase sm:px-5">{PERMISSION_LABELS[p]}</td>
                    {ROLES.map((r) => (
                      <td key={r} className="px-1 py-2.5 text-center sm:px-3">
                        {ROLE_PERMISSIONS[r].includes(p) ? (
                          <Check className="mx-auto size-4 text-[#16A34A]" aria-label="Oui" />
                        ) : (
                          <span className="text-[#C9CDD6]" aria-label="Non">
                            —
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
