import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Bus,
  Camera,
  Check,
  ChevronRight,
  Heart,
  HelpCircle,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Phone,
  Route as RouteIcon,
  Settings,
  Shield,
  TicketCheck,
  Trash2,
  Wallet,
  X,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { UniversityMark } from "@/components/UniversityMark";
import { formatPrice, type ProfileUpdate } from "@/lib/student-shared";
import {
  favoritesQuery,
  profileQuery,
  ticketsQuery,
  universitiesQuery,
} from "@/lib/student-queries";
import { accessQuery } from "@/lib/dash-queries";
import { updateMyProfile, requestOrganizerAccount } from "@/lib/student.functions";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/profil")({
  head: () => ({
    meta: [
      { title: "Mon Compte — KING-BUS 2.0" },
      {
        name: "description",
        content:
          "Gérez votre compte voyageur, vos coordonnées et vos billets de bus KING-BUS 2.0.",
      },
      { property: "og:title", content: "Mon Compte — KING-BUS 2.0" },
      {
        property: "og:description",
        content:
          "Espace voyageur officiel KING-BUS 2.0 : départs Dakar ⇄ Ziguinchor, e-billets et profil.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Profil,
});


const links = [
  { icon: TicketCheck, label: "Historique des trajets", to: "/billets" as const },
  { icon: Heart, label: "Mes favoris", to: "/favoris" as const },
];


function initials(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "É"
  );
}

async function compressAvatar(file: File, maxSize = 400, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(ev.target?.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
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

function Profil() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { signOut } = useAuth();
  const { data: profile, isLoading } = useQuery(profileQuery);
  const { data: access } = useQuery(accessQuery());
  const { data: bookings = [] } = useQuery(ticketsQuery);
  const { data: favorites = [] } = useQuery(favoritesQuery);
  const { data: universities = [] } = useQuery(universitiesQuery);

  const dynamicActions = useMemo(() => {
    const base: Array<{ icon: any; label: string; hint: string; to?: any }> = [
      { icon: Shield, label: "Sécurité et confidentialité", hint: "Mot de passe, appareils" },
      { icon: Settings, label: "Paramètres du compte", hint: "Langue, données" },
      { icon: HelpCircle, label: "Aide et support", hint: "FAQ, WhatsApp support" },
    ];
    const top = [];
    if (access?.isAdmin) {
      top.push({ icon: Shield, label: "Espace Super Admin", hint: "Gestion globale du système", to: "/admin" as const });
    }
    // Show King Bus portal only for admins or organizers
    if (access?.isAdmin || access?.isOrganizer || access?.roles?.includes("organizer")) {
      top.push({
        icon: Bus,
        label: "Portail Exploitation KING-BUS 2.0",
        hint: "Départs Dakar ⇄ Ziguinchor, recettes, manifeste et scanner",
        to: "/organizer/dashboard" as const,
      });
    }
    return [...top, ...base];
  }, [access]);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const modalAvatarInputRef = useRef<HTMLInputElement>(null);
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

  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgForm, setOrgForm] = useState({ name: "", phone: "", studentCard: "", idCard: "" });

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>, isModal = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsUploadingAvatar(true);
      const compressed = await compressAvatar(file);
      if (isModal) {
        setDraft((d) => ({ ...d, avatar_url: compressed }));
      } else {
        await save.mutateAsync({ avatar_url: compressed });
        toast.success("Photo de profil mise à jour !");
      }
    } catch (err) {
      toast.error("Erreur lors du chargement de l'image");
    } finally {
      setIsUploadingAvatar(false);
      if (e.target) e.target.value = "";
    }
  };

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
    setOrgForm((f) => ({
      ...f,
      name: profile.full_name ?? "",
      phone: profile.phone ?? "",
    }));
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

  const orgMutation = useMutation({
    mutationFn: () =>
      requestOrganizerAccount({
        data: {
          name: orgForm.name,
          phone: orgForm.phone,
          studentCardBase64: orgForm.studentCard,
          idCardBase64: orgForm.idCard,
        },
      }),
    onSuccess: () => {
      setOrgModalOpen(false);
      toast.success("Demande envoyée !", {
        description: "Votre demande d'organisateur est en attente de validation.",
      });
    },
    onError: (error) =>
      toast.error("Erreur", {
        description: error instanceof Error ? error.message : undefined,
      }),
  });

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>, key: "studentCard" | "idCard") => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setOrgForm((f) => ({ ...f, [key]: ev.target?.result as string }));
    };
    reader.readAsDataURL(file);
  };

  const university = universities.find((u) => u.id === profile?.university_id);

  const { seats, spent, destinations } = useMemo(() => {
    let seats = 0;
    let spent = 0;
    const dest = new Set<string>();
    for (const b of bookings) {
      seats += b.seats;
      spent += b.amount;
      if (b.caravan) dest.add(b.caravan.to);
    }
    return { seats, spent, destinations: dest.size };
  }, [bookings]);


  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="size-5 animate-spin text-kb-ink" />
      </div>
    );
  }

  const abbr = university?.abbr ?? "CÉ";

  const iconTile = "grid size-9 shrink-0 place-items-center rounded-[12px] bg-kb-ink text-kb-yellow";

  return (
    <div className="min-h-screen bg-[#F3F4F6] pb-28">
      {/* En-tête style flyer */}
      <header className="bg-kb-ink px-4 pb-16 pt-5 text-white">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-extrabold tracking-tight">Mon compte</h1>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-kb-line bg-kb-ink-2 px-3 text-xs font-extrabold transition-colors hover:bg-kb-line"
            >
              <Pencil className="size-3.5 text-kb-yellow" />
              Modifier
            </button>
          </div>

          <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
            <div className="relative shrink-0">
              <div
                onClick={() => avatarInputRef.current?.click()}
                className="group relative cursor-pointer overflow-hidden rounded-[20px] ring-2 ring-kb-yellow"
                title="Changer la photo de profil"
              >
                {isUploadingAvatar ? (
                  <div className="grid size-16 place-items-center bg-kb-ink-2">
                    <Loader2 className="size-6 animate-spin text-kb-yellow" />
                  </div>
                ) : profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name || "Avatar"}
                    className="size-16 object-cover transition-opacity group-hover:opacity-85"
                  />
                ) : (
                  <span className="grid size-16 place-items-center bg-kb-ink-2 text-xl font-extrabold text-kb-yellow">
                    {initials(profile?.full_name ?? "")}
                  </span>
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                  <Camera className="size-5 text-white" />
                </div>
              </div>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                title="Changer la photo de profil"
                aria-label="Changer la photo de profil"
                className="absolute -bottom-1.5 -right-1.5 grid size-7 place-items-center rounded-full bg-kb-yellow text-kb-ink transition-transform hover:scale-110 active:scale-95"
              >
                <Camera className="size-3.5" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleAvatarUpload(e, false)}
              />
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[19px] font-extrabold leading-tight">
                <span className="truncate">{profile?.full_name || "Voyageur"}</span>
                <BadgeCheck className="size-4 shrink-0 text-kb-yellow" />
              </p>
              <p className="truncate text-[13px] font-semibold text-kb-mute">
                {university?.name ?? "Université non renseignée"}
              </p>
              <p className="truncate text-[11px] font-semibold text-kb-mute/70">
                {profile?.student_id || "Numéro étudiant à compléter"}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto -mt-10 max-w-3xl space-y-3 px-4">
        {/* Coordonnées */}
        <section className="overflow-hidden rounded-[18px] border border-border bg-card">
          <div className="flex items-center gap-3 border-b border-border p-3.5">
            <UniversityMark abbr={abbr} showAbbr={false} />
            <div className="min-w-0 flex-1">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Carte étudiant numérique
              </p>
              <p className="truncate text-sm font-extrabold">{profile?.student_id || "—"}</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
              <Check className="size-3" /> Vérifié
            </span>
          </div>
          <dl className="divide-y divide-border">
            {[
              { icon: Phone, label: "Téléphone", value: profile?.phone || "—" },
              { icon: Mail, label: "Email", value: profile?.email || "—" },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-center gap-3 px-3.5 py-3">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
                <dd className="ml-auto min-w-0 truncate text-xs font-extrabold">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Chiffres */}
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { icon: TicketCheck, label: "Billets", value: bookings.length },
            { icon: Wallet, label: "Places réservées", value: seats },
            { icon: RouteIcon, label: "Destinations", value: destinations },
            { icon: Heart, label: "Favoris", value: favorites.length },
          ].map(({ icon: Icon, label, value }) => (
            <article key={label} className="flex items-center gap-3 rounded-[18px] border border-border bg-card p-3.5">
              <span className={iconTile}>
                <Icon className="size-[18px]" />
              </span>
              <span className="min-w-0">
                <span className="block text-[22px] font-extrabold leading-none">{value}</span>
                <span className="mt-1 block truncate text-[11px] font-semibold text-muted-foreground">{label}</span>
              </span>
            </article>
          ))}
        </section>

        {/* Total dépensé */}
        <section className="rounded-[18px] bg-kb-ink p-4 text-white">
          <p className="text-xs font-bold text-kb-mute">Total dépensé en voyages</p>
          <p className="mt-1 text-[28px] font-extrabold leading-none text-kb-yellow">
            {formatPrice(spent)} <span className="text-sm font-bold text-white">FCFA</span>
          </p>
          <p className="mt-1.5 text-[11px] font-semibold text-kb-mute">
            Cumul de vos réservations payées avec Wave.
          </p>
        </section>

        {/* Liens */}
        <section className="overflow-hidden rounded-[18px] border border-border bg-card">
          <ul className="divide-y divide-border">
            {links.map(({ icon: Icon, label, to }) => (
              <li key={label}>
                <Link to={to} className="flex w-full items-center gap-3 px-3.5 py-3 transition-colors hover:bg-[#F3F4F6]">
                  <span className={iconTile}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">{label}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
            {dynamicActions.map(({ icon: Icon, label, hint, to }) => {
              const inner = (
                <>
                  <span className={iconTile}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{label}</span>
                    <span className="block truncate text-[11px] font-medium text-muted-foreground">{hint}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </>
              );
              const rowClass = "flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-[#F3F4F6]";
              return (
                <li key={label}>
                  {to ? (
                    <Link to={to} className={rowClass}>
                      {inner}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (label === "Devenir organisateur") setOrgModalOpen(true);
                      }}
                      className={rowClass}
                    >
                      {inner}
                    </button>
                  )}
                </li>
              );
            })}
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

        <p className="pb-2 text-center text-[11px] font-semibold text-muted-foreground">
          <span className="font-brand font-black italic text-foreground">KING-<span className="text-[#8A6400]">BUS</span></span> — version 2.0.0
        </p>
      </main>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl border border-border/70 bg-card p-5 shadow-lifted sm:rounded-3xl no-scrollbar">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold tracking-tight">Modifier mon profil</h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Fermer"
                className="grid size-9 place-items-center rounded-xl border border-border/70 transition-colors hover:bg-accent"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex flex-col items-center justify-center gap-2 pb-2">
                <div className="relative shrink-0">
                  {draft.avatar_url ? (
                    <img
                      src={draft.avatar_url}
                      alt="Aperçu avatar"
                      className="size-20 rounded-3xl object-cover border border-border/70 shadow-ambient"
                    />
                  ) : (
                    <span className="grid size-20 place-items-center rounded-3xl bg-kb-ink text-2xl font-extrabold text-kb-yellow">
                      {initials(draft.full_name || "")}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => modalAvatarInputRef.current?.click()}
                    className="absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full bg-kb-yellow text-kb-ink hover:scale-110"
                    title="Changer la photo"
                  >
                    <Camera className="size-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => modalAvatarInputRef.current?.click()}
                    className="text-xs font-bold text-[#8A6400] hover:underline"
                  >
                    Changer la photo
                  </button>
                  {draft.avatar_url && (
                    <>
                      <span className="text-xs text-muted-foreground">•</span>
                      <button
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, avatar_url: null }))}
                        className="flex items-center gap-1 text-xs font-semibold text-danger hover:underline"
                      >
                        <Trash2 className="size-3" /> Supprimer
                      </button>
                    </>
                  )}
                </div>
                <input
                  ref={modalAvatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleAvatarUpload(e, true)}
                />
              </div>

              {(
                [
                  { key: "full_name", label: "Nom complet", type: "text" },
                  { key: "student_id", label: "Numéro étudiant", type: "text" },
                  { key: "phone", label: "Téléphone", type: "tel" },
                  { key: "email", label: "Email", type: "email" },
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
              disabled={save.isPending}
              onClick={() =>
                save.mutate({
                  full_name: draft.full_name,
                  student_id: draft.student_id || null,
                  phone: draft.phone || null,
                  email: draft.email || null,
                  university_id: draft.university_id,
                  avatar_url: draft.avatar_url,
                })
              }
              className="mt-5 w-full rounded-[14px] bg-kb-yellow py-3.5 text-sm font-extrabold text-kb-ink transition-[filter] hover:brightness-105 disabled:opacity-70"
            >
              {save.isPending ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        </div>
      )}

      {orgModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl border border-border/70 bg-card p-5 shadow-lifted sm:rounded-3xl no-scrollbar">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold tracking-tight">Devenir Organisateur</h2>
              <button
                type="button"
                onClick={() => setOrgModalOpen(false)}
                aria-label="Fermer"
                className="grid size-9 place-items-center rounded-xl border border-border/70 transition-colors hover:bg-accent"
              >
                <X className="size-4" />
              </button>
            </div>
            
            <p className="mt-2 text-sm text-muted-foreground">
              Renseignez vos informations pour que l'administration valide votre profil d'organisateur.
            </p>

            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Nom et Prénom</span>
                <input
                  type="text"
                  value={orgForm.name}
                  onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                  placeholder="Ex: Amicale des Étudiants"
                  className="mt-1 w-full rounded-2xl border border-border/70 bg-background px-3 py-2.5 text-sm font-medium focus:border-kb-ink focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Numéro de téléphone</span>
                <input
                  type="tel"
                  value={orgForm.phone}
                  onChange={(e) => setOrgForm({ ...orgForm, phone: e.target.value })}
                  placeholder="Ex: 77 123 45 67"
                  className="mt-1 w-full rounded-2xl border border-border/70 bg-background px-3 py-2.5 text-sm font-medium focus:border-kb-ink focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground flex items-center gap-1">
                  Carte Étudiant <Upload className="size-3" />
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => handleFile(e, "studentCard")}
                  className="mt-1 block w-full text-sm text-muted-foreground
                    file:mr-4 file:rounded-xl file:border-0
                    file:bg-accent file:px-4 file:py-2
                    file:text-sm file:font-semibold file:text-kb-ink
                    hover:file:bg-accent/80"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground flex items-center gap-1">
                  Carte d'Identité Nationale (CIN) <Upload className="size-3" />
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => handleFile(e, "idCard")}
                  className="mt-1 block w-full text-sm text-muted-foreground
                    file:mr-4 file:rounded-xl file:border-0
                    file:bg-accent file:px-4 file:py-2
                    file:text-sm file:font-semibold file:text-kb-ink
                    hover:file:bg-accent/80"
                />
              </label>
            </div>

            <button
              type="button"
              disabled={
                orgMutation.isPending ||
                !orgForm.name ||
                !orgForm.phone ||
                !orgForm.studentCard ||
                !orgForm.idCard
              }
              onClick={() => orgMutation.mutate()}
              className="mt-5 w-full rounded-[14px] bg-kb-yellow py-3.5 text-sm font-extrabold text-kb-ink transition-[filter] hover:brightness-105 disabled:opacity-50"
            >
              {orgMutation.isPending ? "Envoi en cours..." : "Soumettre la demande"}
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
