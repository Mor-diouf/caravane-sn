import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Image, Megaphone, Phone, Save, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel } from "@/components/organizer/ui";
import { orgSettingsQuery } from "@/lib/dash-queries";
import { organizerUpdateSettings } from "@/lib/organizer.functions";
import { sendAnnouncement } from "@/lib/notifications.functions";
import { BRAND } from "@/lib/brand";

export const Route = createFileRoute("/_authenticated/organizer/settings")({
  head: () => ({ meta: [{ title: "Paramètres — Espace King-Bus" }] }),
  component: SettingsPage,
});

type FormState = {
  name: string;
  description: string;
  phone: string;
  whatsapp: string;
  /** Branding fields — displayed on tickets and caravan pages */
  logo_url: string;
  slogan: string;
  support_phone: string;
};

function SettingsPage() {
  const queryClient = useQueryClient();
  const { data: settings, isLoading } = useQuery(orgSettingsQuery());
  const updateFn = useServerFn(organizerUpdateSettings);

  const [form, setForm] = useState<FormState>({
    name: "",
    description: "",
    phone: "",
    whatsapp: "",
    logo_url: "",
    slogan: "",
    support_phone: "",
  });

  const [logoPreviewError, setLogoPreviewError] = useState(false);

  useEffect(() => {
    if (settings) {
      setForm({
        name: settings.name ?? "",
        description: settings.description ?? "",
        phone: settings.phone ?? "",
        whatsapp: settings.whatsapp ?? "",
        logo_url: (settings as any).logo_url ?? "",
        slogan: (settings as any).slogan ?? "",
        support_phone: (settings as any).support_phone ?? "",
      });
      setLogoPreviewError(false);
    }
  }, [settings]);

  const updateMutation = useMutation({
    mutationFn: (data: Partial<FormState>) =>
      updateFn({
        data: {
          ...data,
          logo_url: data.logo_url || null,
          slogan: data.slogan || null,
          support_phone: data.support_phone || null,
        } as never,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organizer"] });
      toast.success("Paramètres enregistrés");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const field =
    (key: keyof FormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const inputClass =
    "h-10 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring/40";

  return (
    <>
      <PageHeader title="Paramètres" subtitle="Votre organisation, vos paiements et vos alertes." />

      {isLoading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Chargement des paramètres…</p>
      ) : (
        <form
          className="grid grid-cols-1 gap-4 lg:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            updateMutation.mutate(form);
          }}
        >
          {/* ── Profil de la compagnie ── */}
          <Panel title="Profil de la compagnie" description="Visible par les voyageurs dans l'application">
            <div className="mb-4 flex items-center gap-3">
              {form.logo_url && !logoPreviewError ? (
                <img
                  src={form.logo_url}
                  alt={form.name}
                  onError={() => setLogoPreviewError(true)}
                  className="size-12 rounded-2xl object-cover border border-border/60 shadow-sm"
                />
              ) : (
                <span className="grid size-12 place-items-center rounded-2xl bg-gradient-primary text-primary-foreground">
                  <Building2 className="size-5" />
                </span>
              )}
              <div>
                <p className="font-bold">{form.name || "KING-BUS"}</p>
                {form.slogan ? (
                  <p className="text-xs text-muted-foreground italic">{form.slogan}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">{BRAND.tagline}</p>
                )}
              </div>
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                  Nom de la compagnie
                </span>
                <input value={form.name} onChange={field("name")} maxLength={120} className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Description</span>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={field("description")}
                  maxLength={1000}
                  className="w-full rounded-xl border border-border bg-card p-3 text-sm outline-none focus:ring-2 focus:ring-ring/40"
                />
              </label>
            </div>
          </Panel>

          {/* ── Identité & Marque ── */}
          <Panel
            title="Identité & Marque"
            description="Logo et slogan affichés sur les billets QR des passagers"
          >
            <div className="space-y-3">
              {/* Logo Upload */}
              <label className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Image className="size-3.5" /> Logo de la marque (Téléversement)
                </span>
                <input
                  type="file"
                  accept="image/png, image/jpeg, image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 2 * 1024 * 1024) {
                      toast.error("L'image est trop lourde (max 2 Mo)");
                      return;
                    }
                    setLogoPreviewError(false);
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                      if (typeof evt.target?.result === "string") {
                        setForm((f) => ({ ...f, logo_url: evt.target!.result as string }));
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                  className="w-full cursor-pointer text-sm text-muted-foreground file:mr-4 file:cursor-pointer file:rounded-xl file:border-0 file:bg-primary/10 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-primary transition-colors hover:file:bg-primary/20"
                />
              </label>

              {/* Logo live preview */}
              {form.logo_url && (
                <div className="flex items-center gap-3 rounded-xl bg-muted/50 p-3 border border-border/50">
                  {!logoPreviewError ? (
                    <img
                      src={form.logo_url}
                      alt="Aperçu logo"
                      onError={() => setLogoPreviewError(true)}
                      className="size-14 rounded-xl object-contain border border-border/60 bg-white p-1"
                    />
                  ) : (
                    <div className="grid size-14 place-items-center rounded-xl border border-dashed border-destructive/50 bg-destructive/10 text-destructive">
                      <Image className="size-5" />
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {logoPreviewError
                      ? "⚠️ URL invalide — vérifiez le lien de l'image"
                      : "✅ Aperçu du logo — apparaîtra sur les billets passagers"}
                  </p>
                </div>
              )}

              {/* Slogan */}
              <label className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Sparkles className="size-3.5" /> Slogan / Devise
                </span>
                <input
                  value={form.slogan}
                  onChange={field("slogan")}
                  maxLength={200}
                  placeholder="Ex : Votre confort, notre priorité !"
                  className={inputClass}
                />
              </label>

              {/* Support phone */}
              <label className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Phone className="size-3.5" /> Téléphone d'assistance passagers
                </span>
                <input
                  value={form.support_phone}
                  onChange={field("support_phone")}
                  maxLength={40}
                  placeholder="Ex : +221 77 000 00 00"
                  className={inputClass}
                />
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Affiché sur le billet en cas de problème lors du voyage.
                </p>
              </label>
            </div>
          </Panel>

          {/* ── Contact ── */}
          <div className="space-y-4">
            <Panel title="Contact" description="Coordonnées visibles pour vos passagers">
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Téléphone</span>
                  <input value={form.phone} onChange={field("phone")} maxLength={40} className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">WhatsApp</span>
                  <input value={form.whatsapp} onChange={field("whatsapp")} maxLength={40} className={inputClass} />
                </label>
              </div>
            </Panel>

            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-primary py-3 text-sm font-bold text-primary-foreground shadow-ambient disabled:opacity-60"
            >
              <Save className="size-4" />{" "}
              {updateMutation.isPending ? "Enregistrement…" : "Enregistrer les modifications"}
            </button>
          </div>
        </form>
      )}

      <AnnouncementPanel />
    </>
  );
}

/** Message envoyé à tous les voyageurs qui acceptent les offres et nouveautés. */
function AnnouncementPanel() {
  const sendFn = useServerFn(sendAnnouncement);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [confirming, setConfirming] = useState(false);

  const send = useMutation({
    mutationFn: () => sendFn({ data: { title, body } }),
    onSuccess: ({ recipients }) => {
      toast.success(
        recipients > 0
          ? `Annonce envoyée à ${recipients} voyageur${recipients > 1 ? "s" : ""}`
          : "Aucun voyageur n'accepte les annonces pour le moment",
      );
      setTitle("");
      setBody("");
      setConfirming(false);
    },
    onError: (error: Error) => {
      toast.error(error.message);
      setConfirming(false);
    },
  });

  const ready = title.trim().length >= 3 && body.trim().length >= 5;
  const inputClass =
    "h-10 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring/40";

  return (
    <Panel
      className="mt-4"
      title={
        <span className="flex items-center gap-2">
          <Megaphone className="size-4" /> Annonce aux voyageurs
        </span>
      }
      description="Nouveau trajet, promotion, fête… Reçue dans l'application par les voyageurs qui acceptent les offres et nouveautés."
    >
      <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Titre</span>
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setConfirming(false);
            }}
            maxLength={80}
            placeholder="Ex : Départs supplémentaires pour la Tabaski"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
            Message ({body.length}/300)
          </span>
          <textarea
            rows={3}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              setConfirming(false);
            }}
            maxLength={300}
            placeholder="Ex : Trois départs par jour du 10 au 14 juin. Réservez tôt dans l'application !"
            className="w-full rounded-xl border border-border bg-card p-3 text-sm outline-none focus:ring-2 focus:ring-ring/40"
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {confirming && (
          <span className="text-xs font-semibold text-muted-foreground">
            L'annonce partira tout de suite. Confirmer ?
          </span>
        )}
        {confirming && (
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="h-10 rounded-xl border border-border px-4 text-sm font-bold"
          >
            Annuler
          </button>
        )}
        <button
          type="button"
          disabled={!ready || send.isPending}
          onClick={() => (confirming ? send.mutate() : setConfirming(true))}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-kb-ink px-4 text-sm font-bold text-white disabled:opacity-50"
        >
          <Send className="size-4" />
          {send.isPending ? "Envoi…" : confirming ? "Oui, envoyer" : "Envoyer l'annonce"}
        </button>
      </div>
    </Panel>
  );
}
