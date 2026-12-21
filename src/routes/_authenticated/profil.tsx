import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Bus,
  Camera,
  ChevronRight,
  GraduationCap,
  Heart,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Phone,
  Shield,
  TicketCheck,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { GainsCard, GainsHistory } from "@/components/MyGains";
import { UniversityMark } from "@/components/UniversityMark";
import { Switch } from "@/components/ui/switch";
import type { ProfileUpdate } from "@/lib/student-shared";
import {
  favoritesQuery,
  gainsQuery,
  profileQuery,
  ticketsQuery,
  universitiesQuery,
} from "@/lib/student-queries";
import { accessQuery } from "@/lib/dash-queries";
import { updateMyProfile } from "@/lib/student.functions";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/profil")({
  head: () => ({
    meta: [
      { title: "Mon compte — KING-BUS" },
      {
        name: "description",
        content: "Vos gains King-Bus, vos billets et vos informations de voyageur.",
      },
      { property: "og:title", content: "Mon compte — KING-BUS" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Profil,
});

function initials(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "KB"
  );
}

async function compressAvatar(file: File, maxSize = 400, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(ev.target?.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = ev.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

type Draft = {
  full_name: string;
  student_id: string;
  phone: string;
  email: string;
  university_id: string | null;
  avatar_url: string | null;
};

const iconTile = "grid size-9 shrink-0 place-items-center rounded-[12px] bg-kb-ink text-kb-yellow";
const rowClass =
  "flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-[#F3F4F6]";

function Profil() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { signOut } = useAuth();
  const { data: profile, isLoading } = useQuery(profileQuery);
  const { data: gains, error: gainsError } = useQuery(gainsQuery);
  const { data: access } = useQuery(accessQuery());
  const { data: bookings = [] } = useQuery(ticketsQuery);
  const { data: favorites = [] } = useQuery(favoritesQuery);
  const { data: universities = [] } = useQuery(universitiesQuery);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    full_name: "",
    student_id: "",
    phone: "",
    email: "",
    university_id: null,
    avatar_url: null,
  });

  useEffect(() => {
    if (!profile) return;
    setDraft({
      full_name: profile.full_name ?? "",
      student_id: profile.student_id ?? "",
      phone: profile.phone ?? "",
      email: profile.email ?? "",
      university_id: profile.university_id ?? null,
      avatar_url: profile.avatar_url ?? null,
    });
  }, [profile]);

  const save = useMutation({
    mutationFn: (input: ProfileUpdate) => updateMyProfile({ data: input }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
      setEditing(false);
      toast.success("Profil mis à jour");
    },
    onError: (error) =>
      toast.error("Mise à jour impossible", {
        description: error instanceof Error ? error.message : undefined,
      }),
  });

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>, intoDraft: boolean) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsUploadingAvatar(true);
      const compressed = await compressAvatar(file);
      if (intoDraft) setDraft((d) => ({ ...d, avatar_url: compressed }));
      else await save.mutateAsync({ avatar_url: compressed });
    } catch {
      toast.error("Erreur lors du chargement de l'image");
    } finally {
      setIsUploadingAvatar(false);
      e.target.value = "";
    }
  };

  const upcoming = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.status === "confirmed" &&
          b.caravan &&
          new Date(b.caravan.departureAt).getTime() > Date.now(),
      ).length,
    [bookings],
  );

  const staffLinks = useMemo(() => {
    const list: Array<{
      label: string;
      hint: string;
      to: "/admin" | "/organizer/dashboard";
      icon: typeof Bus;
    }> = [];
    if (access?.isAdmin)
      list.push({
        label: "Administration",
        hint: "Gestion de la plateforme",
        to: "/admin",
        icon: Shield,
      });
    if (access?.staffRole)
      list.push({
        label: "Espace King-Bus",
        hint: "Départs, réservations, scanner, caisse",
        to: "/organizer/dashboard",
        icon: Bus,
      });
    return list;
  }, [access]);

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="size-5 animate-spin text-kb-ink" />
      </div>
    );
  }

  const university = universities.find((u) => u.id === profile?.university_id);
  const name = profile?.full_name?.trim() || "Voyageur";

  return (
    <div className="min-h-screen bg-[#F3F4F6] pb-28">
      <header className="bg-kb-ink px-4 pb-14 pt-5 text-white">
        <div className="mx-auto flex max-w-xl items-center gap-4">
          <button
            type="button"
            onClick={() => avatarInputRef.current?.click()}
            title="Changer la photo de profil"
            className="relative shrink-0 overflow-hidden rounded-[18px] ring-2 ring-kb-yellow"
          >
            {isUploadingAvatar ? (
              <span className="grid size-14 place-items-center bg-kb-ink-2">
                <Loader2 className="size-5 animate-spin text-kb-yellow" />
              </span>
            ) : profile?.avatar_url ? (
              <img src={profile.avatar_url} alt={name} className="size-14 object-cover" />
            ) : (
              <span className="grid size-14 place-items-center bg-kb-ink-2 text-lg font-extrabold text-kb-yellow">
                {initials(name)}
              </span>
            )}
            <span className="absolute bottom-0 right-0 grid size-5 place-items-center rounded-tl-lg bg-kb-yellow text-kb-ink">
              <Camera className="size-3" />
            </span>
          </button>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleAvatarUpload(e, false)}
          />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-extrabold leading-tight">{name}</h1>
            <p className="truncate text-[13px] font-semibold text-kb-mute">
              {profile?.phone || profile?.email || "Mon compte"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[12px] border border-kb-line bg-kb-ink-2 px-3 text-xs font-extrabold hover:bg-kb-line"
          >
            <Pencil className="size-3.5 text-kb-yellow" /> Modifier
          </button>
        </div>
      </header>

      <main className="relative z-10 mx-auto -mt-8 max-w-xl space-y-3 px-4">
        {!profile?.phone && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex w-full items-center gap-3 rounded-[18px] border border-amber-300 bg-amber-50 p-3.5 text-left"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-kb-yellow text-kb-ink">
              <Phone className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold text-[#121317]">
                Ajoutez votre numéro de téléphone
              </span>
              <span className="block text-[12px] font-medium text-[#5B6070]">
                Pour vos billets et pour recevoir vos gains sur Wave.
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-[#5B6070]" />
          </button>
        )}

        {gains ? (
          <GainsCard gains={gains} defaultPhone={profile?.phone ?? ""} />
        ) : (
          <section className="grid h-40 place-items-center rounded-[20px] bg-kb-ink text-[13px] font-semibold text-kb-mute">
            {gainsError ? (
              "Vos gains sont momentanément indisponibles."
            ) : (
              <Loader2 className="size-5 animate-spin text-kb-yellow" />
            )}
          </section>
        )}

        <section className="overflow-hidden rounded-[18px] border border-border bg-card">
          <ul className="divide-y divide-border">
            <li>
              <Link to="/billets" className={rowClass}>
                <span className={iconTile}>
                  <TicketCheck className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">Mes billets</span>
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    {upcoming > 0
                      ? `${upcoming} voyage${upcoming > 1 ? "s" : ""} à venir`
                      : "Vos QR codes et votre historique"}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
            <li>
              <Link to="/favoris" className={rowClass}>
                <span className={iconTile}>
                  <Heart className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">Mes favoris</span>
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    {favorites.length} départ{favorites.length > 1 ? "s" : ""} enregistré
                    {favorites.length > 1 ? "s" : ""}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          </ul>
        </section>

        {gains && (
          <section className="overflow-hidden rounded-[18px] border border-border bg-card">
            <h2 className="border-b border-border px-3.5 py-3 text-sm font-extrabold">
              Historique des gains
            </h2>
            <GainsHistory gains={gains} />
          </section>
        )}

        <section className="overflow-hidden rounded-[18px] border border-border bg-card">
          <h2 className="border-b border-border px-3.5 py-3 text-sm font-extrabold">
            Mes informations
          </h2>
          <dl className="divide-y divide-border">
            {[
              { icon: Phone, label: "Téléphone", value: profile?.phone || "—" },
              { icon: Mail, label: "E-mail", value: profile?.email || "—" },
              { icon: GraduationCap, label: "Université", value: university?.abbr || "—" },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-center gap-3 px-3.5 py-3">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
                <dd className="ml-auto min-w-0 truncate text-xs font-extrabold">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {profile && (
          <NotificationPrefs
            departures={profile.notify_departures}
            promos={profile.notify_promos}
          />
        )}

        <section className="overflow-hidden rounded-[18px] border border-border bg-card">
          <ul className="divide-y divide-border">
            {staffLinks.map(({ label, hint, to, icon: Icon }) => (
              <li key={to}>
                <Link to={to} className={rowClass}>
                  <span className={iconTile}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{label}</span>
                    <span className="block truncate text-[11px] font-medium text-muted-foreground">
                      {hint}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  queryClient.clear();
                  navigate({ to: "/" });
                }}
                className="flex w-full items-center gap-3 px-3.5 py-3 text-left text-sm font-extrabold text-red-700 transition-colors hover:bg-red-50"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-red-50">
                  <LogOut className="size-4" />
                </span>
                Déconnexion
              </button>
            </li>
          </ul>
        </section>
      </main>

      {editing && (
        <EditProfileSheet
          draft={draft}
          setDraft={setDraft}
          universities={universities}
          uploading={isUploadingAvatar}
          onAvatar={(e) => handleAvatarUpload(e, true)}
          saving={save.isPending}
          onSave={() =>
            save.mutate({
              full_name: draft.full_name,
              student_id: draft.student_id || null,
              phone: draft.phone || null,
              email: draft.email || null,
              university_id: draft.university_id,
              avatar_url: draft.avatar_url,
            })
          }
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function EditProfileSheet({
  draft,
  setDraft,
  universities,
  uploading,
  onAvatar,
  saving,
  onSave,
  onClose,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  universities: Array<{ id: string; abbr: string; name: string }>;
  uploading: boolean;
  onAvatar: (e: React.ChangeEvent<HTMLInputElement>) => void;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="no-scrollbar max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-border/70 bg-card p-5 shadow-lifted sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold tracking-tight">Modifier mon profil</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="grid size-9 place-items-center rounded-xl border border-border/70 transition-colors hover:bg-accent"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-4">
          {uploading ? (
            <span className="grid size-16 place-items-center rounded-2xl bg-kb-ink">
              <Loader2 className="size-5 animate-spin text-kb-yellow" />
            </span>
          ) : draft.avatar_url ? (
            <img src={draft.avatar_url} alt="" className="size-16 rounded-2xl object-cover" />
          ) : (
            <span className="grid size-16 place-items-center rounded-2xl bg-kb-ink text-xl font-extrabold text-kb-yellow">
              {initials(draft.full_name)}
            </span>
          )}
          <div className="flex flex-col items-start gap-1.5">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="text-xs font-bold text-[#8A6400] hover:underline"
            >
              Changer la photo
            </button>
            {draft.avatar_url && (
              <button
                type="button"
                onClick={() => setDraft({ ...draft, avatar_url: null })}
                className="flex items-center gap-1 text-xs font-semibold text-danger hover:underline"
              >
                <Trash2 className="size-3" /> Supprimer
              </button>
            )}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={onAvatar}
          />
        </div>

        <div className="mt-4 space-y-3">
          {(
            [
              { key: "full_name", label: "Nom complet", type: "text" },
              { key: "phone", label: "Téléphone (Wave)", type: "tel" },
              { key: "email", label: "E-mail", type: "email" },
              { key: "student_id", label: "Numéro étudiant (facultatif)", type: "text" },
            ] as const
          ).map(({ key, label, type }) => (
            <label key={key} className="block">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {label}
              </span>
              <input
                type={type}
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                className="mt-1 w-full rounded-2xl border border-border/70 bg-background px-3 py-2.5 text-sm font-medium focus:border-kb-ink focus:outline-none"
              />
            </label>
          ))}

          <div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Université
            </span>
            <ul className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
              {universities.map((u) => {
                const active = draft.university_id === u.id;
                return (
                  <li key={u.id}>
                    <button
                      type="button"
                      title={u.name}
                      onClick={() => setDraft({ ...draft, university_id: u.id })}
                      className={cn(
                        "flex w-[70px] flex-col items-center gap-1 rounded-2xl border p-2 transition-all",
                        active
                          ? "border-kb-ink bg-[#F3F4F6] ring-1 ring-kb-ink"
                          : "border-border/70 hover:border-kb-ink/50",
                      )}
                    >
                      <UniversityMark abbr={u.abbr} active={active} showAbbr={false} />
                      <span className="w-full truncate text-center text-[10px] font-semibold">
                        {u.abbr}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="mt-5 w-full rounded-[14px] bg-kb-yellow py-3.5 text-sm font-extrabold text-kb-ink transition-[filter] hover:brightness-105 disabled:opacity-70"
        >
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </div>
  );
}

/** Choix des notifications facultatives. Les alertes importantes (confirmation, annulation, changement d'horaire) sont toujours envoyées. */
function NotificationPrefs({ departures, promos }: { departures: boolean; promos: boolean }) {
  const queryClient = useQueryClient();
  const update = useMutation({
    mutationFn: (input: ProfileUpdate) => updateMyProfile({ data: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["profile"] }),
    onError: (error) =>
      toast.error("Réglage non enregistré", {
        description: error instanceof Error ? error.message : undefined,
      }),
  });
  const pending = update.isPending ? update.variables : undefined;

  const rows = [
    {
      key: "notify_departures" as const,
      label: "Rappels avant le départ",
      hint: "La veille et 2 heures avant, avec le lieu de rendez-vous et votre siège.",
      value: pending?.notify_departures ?? departures,
    },
    {
      key: "notify_promos" as const,
      label: "Offres et nouveautés",
      hint: "Nouveaux trajets, promotions et annonces de la compagnie.",
      value: pending?.notify_promos ?? promos,
    },
  ];

  return (
    <section className="overflow-hidden rounded-[18px] border border-border bg-card">
      <h2 className="flex items-center gap-2 border-b border-border px-3.5 py-3 text-sm font-extrabold">
        <Bell className="size-4 text-muted-foreground" /> Notifications
      </h2>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.key}>
            <label className="flex cursor-pointer items-center gap-3 px-3.5 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">{row.label}</span>
                <span className="block text-[11px] font-medium text-muted-foreground">{row.hint}</span>
              </span>
              <Switch
                checked={row.value}
                disabled={update.isPending}
                onCheckedChange={(checked) => update.mutate({ [row.key]: checked })}
              />
            </label>
          </li>
        ))}
      </ul>
      <p className="border-t border-border bg-[#F8F9FB] px-3.5 py-2.5 text-[11px] font-medium text-muted-foreground">
        Les confirmations, annulations et changements d'horaire vous sont toujours envoyés.
      </p>
    </section>
  );
}
