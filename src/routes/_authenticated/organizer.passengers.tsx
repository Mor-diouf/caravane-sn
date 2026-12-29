import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bus, ChevronDown, Download, Layers, MapPin, MessageCircle, Phone, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Avatar, EmptyState, KpiCard, PageHeader, Panel } from "@/components/organizer/ui";
import { ChoicePicker, type Choice } from "@/components/ChoicePicker";
import { orgBookingsQuery, orgCaravansQuery } from "@/lib/dash-queries";
import { fcfa, fmt } from "@/lib/organizer";
import { groupByBoarding } from "@/lib/boarding-groups";
import { passengerManifestPdf } from "@/lib/pdf-export";
import { saveFile } from "@/lib/save-file";

export const Route = createFileRoute("/_authenticated/organizer/passengers")({
  head: () => ({ meta: [{ title: "Voyageurs — Espace King-Bus" }] }),
  component: PassengersPage,
});

function PassengersPage() {
  const [query, setQuery] = useState("");
  const [selectedCaravanId, setSelectedCaravanId] = useState<string>("all");
  const { data: dbBookings } = useQuery(orgBookingsQuery());
  const { data: dbCaravans } = useQuery(orgCaravansQuery());

  const caravans = dbCaravans ?? [];
  const selectedCaravan = caravans.find((c) => c.id === selectedCaravanId);

  // Départs à venir d'abord (du plus proche au plus lointain), puis les passés
  const caravanChoices = useMemo<Choice[]>(() => {
    const now = Date.now();
    const when = (iso: string) =>
      new Date(iso).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" });
    const list = caravans
      .filter((c) => c.status !== "cancelled")
      .map((c) => ({ c, t: new Date(c.departure_at).getTime() }))
      .sort((a, b) => (a.t >= now) !== (b.t >= now) ? (a.t >= now ? -1 : 1) : a.t >= now ? a.t - b.t : b.t - a.t);
    return [
      { value: "all", label: "Tous les départs", hint: "Tous les voyageurs payés", icon: <Layers className="size-4 text-[#5B6070]" /> },
      ...list.map(({ c, t }) => ({
        value: c.id,
        label: `${c.from_label.trim()} → ${c.to_label.trim()}`,
        hint: `${when(c.departure_at)}${c.pickup ? ` · ${c.pickup}` : ""}`,
        group: t >= now ? "À venir" : "Passés",
        icon: <Bus className="size-4 text-kb-yellow" />,
      })),
    ];
  }, [caravans]);

  // Filtrage selon la caravane sélectionnée
  const filteredBookings = useMemo(() => {
    if (!dbBookings) return [];
    const paidBookings = dbBookings.filter((b) => b.status === "confirmed");
    if (selectedCaravanId === "all") return paidBookings;
    return paidBookings.filter((b) => b.caravanId === selectedCaravanId);
  }, [dbBookings, selectedCaravanId]);

  const passengerList = useMemo(() => {
    if (!filteredBookings) return [];

    if (selectedCaravanId !== "all") {
      // Affichage passager par passager / billet pour cette caravane
      return filteredBookings.map((b) => ({
        id: b.id,
        name: b.student || "Étudiant",
        initials: (b.student || "E").substring(0, 2).toUpperCase(),
        university: b.university || "Non renseigné",
        phone: b.phone || "—",
        reference: b.reference,
        trips: b.seats,
        seats: b.seats,
        spent: b.amount,
        amount: b.amount,
        paymentStatus: b.paymentStatus,
        status: b.status,
        pickupStop: b.pickupStop,
        lastTrip: b.departureAt ? new Date(b.departureAt).toLocaleDateString("fr-FR") : new Date(b.createdAt).toLocaleDateString("fr-FR"),
      }));
    }

    // Vue agrégée par étudiant quand "Toutes les caravanes" est sélectionné
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        initials: string;
        university: string;
        phone: string;
        trips: number;
        spent: number;
        lastTripDate: string;
      }
    >();

    for (const b of filteredBookings) {
      const key = b.email || b.phone || b.student;
      const cur = map.get(key) ?? {
        id: b.id,
        name: b.student || "Étudiant",
        initials: (b.student || "E").substring(0, 2).toUpperCase(),
        university: b.university || "Non renseigné",
        phone: b.phone || "—",
        trips: 0,
        spent: 0,
        lastTripDate: b.createdAt,
      };

      cur.trips += b.seats;
      cur.spent += b.amount;
      if (b.university && b.university !== "—" && cur.university === "Non renseigné") {
        cur.university = b.university;
      }
      if (new Date(b.createdAt) > new Date(cur.lastTripDate)) {
        cur.lastTripDate = b.createdAt;
      }
      map.set(key, cur);
    }

    return [...map.values()].map((p) => ({
      ...p,
      seats: p.trips,
      amount: p.spent,
      lastTrip: new Date(p.lastTripDate).toLocaleDateString("fr-FR"),
    }));
  }, [filteredBookings, selectedCaravanId]);

  const rows = useMemo(
    () =>
      passengerList.filter(
        (p) =>
          p.name.toLowerCase().includes(query.toLowerCase()) ||
          p.university.toLowerCase().includes(query.toLowerCase()) ||
          p.phone.includes(query),
      ),
    [passengerList, query],
  );

  // Un départ choisi : voyageurs regroupés par lieu de montée, comme dans le PDF
  const groups = useMemo(
    () =>
      selectedCaravan
        ? groupByBoarding<(typeof rows)[number]>(rows, selectedCaravan)
        : [{ key: "all", city: "", place: "", time: "", seats: 0, passengers: rows }],
    [rows, selectedCaravan],
  );

  const totalSpent = rows.reduce((a, p) => a + (p.spent || p.amount || 0), 0);
  const totalSeats = rows.reduce((a, p) => a + (p.seats || p.trips || 1), 0);

  const handleExportPdf = async () => {
    if (!selectedCaravan) {
      toast.error("Action requise", {
        description: "Choisissez un départ avant de télécharger la liste.",
      });
      return;
    }

    if (rows.length === 0) {
      toast.error("Aucun passager à exporter.");
      return;
    }

    const { blob, filename } = passengerManifestPdf(selectedCaravan, rows);
    await saveFile(blob, filename, `Liste de ${rows.length} voyageur${rows.length > 1 ? "s" : ""} enregistrée`);
  };

  return (
    <>
      <PageHeader
        title={selectedCaravan ? `${selectedCaravan.from_label.trim()} → ${selectedCaravan.to_label.trim()}` : "Voyageurs"}
        subtitle="Consultez et exportez la liste des voyageurs par départ ou pour tous les départs."
        actions={
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground shadow-md transition-all hover:opacity-90 active:scale-95"
          >
            <Download className="size-4" /> Exporter en PDF
          </button>
        }
      />

      {/* Choix du départ */}
      <div className="mb-4 flex flex-col gap-2 rounded-[20px] bg-white p-3 shadow-[0_1px_3px_rgba(14,15,19,0.06)] sm:flex-row sm:items-center sm:gap-4 sm:p-4">
        <span className="px-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#5B6070]">Départ</span>
        <ChoicePicker
          value={selectedCaravanId}
          onChange={setSelectedCaravanId}
          options={caravanChoices}
          title="Choisir un départ"
          description="La liste et l'export PDF portent sur ce départ."
          searchPlaceholder="Ville, date, gare…"
          className="flex h-14 w-full items-center rounded-[14px] border border-[#E3E5EA] bg-white px-2.5 transition-colors hover:border-[#C9CDD6] sm:max-w-md"
          renderTrigger={(sel, open) => (
            <span className="flex w-full items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[#F3F4F6]">
                {sel?.value === "all" || !sel ? <Layers className="size-4 text-[#5B6070]" /> : <Bus className="size-4 text-kb-yellow" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-extrabold text-[#121317]">{sel?.label ?? "Tous les départs"}</span>
                {sel?.hint && <span className="block truncate text-[11px] font-semibold text-[#5B6070]">{sel.hint}</span>}
              </span>
              <ChevronDown className={`size-4 shrink-0 text-[#5B6070] transition-transform ${open ? "rotate-180" : ""}`} />
            </span>
          )}
        />
        {selectedCaravan?.pickup && (
          <span className="inline-flex items-center gap-1.5 px-1 text-xs font-semibold text-[#5B6070] sm:ml-auto">
            <MapPin className="size-3.5 text-kb-yellow" /> Montée : {selectedCaravan.pickup}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <KpiCard title="Voyageurs" value={String(rows.length)} icon={Users} />
        <KpiCard title="Places" value={`${totalSeats}`} secondary={selectedCaravan ? "Pour ce car" : "Tous trajets"} accent="info" icon={Users} />
        <KpiCard title="Montant" value={`${fmt(totalSpent)} F`} accent="mint" icon={Users} />
      </div>

      <Panel className="mt-4" bodyClassName="p-0">
        <div className="flex items-center gap-3 border-b border-border p-3 sm:p-4">
          <label className="relative flex w-full items-center sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
            <span className="sr-only">Rechercher un voyageur</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nom ou téléphone…"
              className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring/40"
            />
          </label>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={Users} message="Aucun voyageur trouvé pour cette recherche." />
        ) : (
          <ul className="divide-y divide-border">
            {groups.map((g) => (
              <Fragment key={g.key}>
                {selectedCaravan && (
                  <li className="flex items-center gap-2 bg-[#F3F4F6] px-4 py-2.5 sm:px-5">
                    <MapPin className="size-4 shrink-0 text-kb-yellow" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-extrabold text-[#121317]">
                        {g.city}
                        {g.time && ` · ${g.time}`}
                      </span>
                      {g.place && <span className="block truncate text-[11px] font-semibold text-[#5B6070]">{g.place}</span>}
                    </span>
                    <span className="shrink-0 text-xs font-bold text-[#5B6070]">
                      {g.seats} place{g.seats > 1 ? "s" : ""}
                    </span>
                  </li>
                )}
                {g.passengers.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-5 sm:py-4">
                    <Avatar initials={p.initials} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{p.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[p.university, p.phone].filter((v) => v && v !== "—").join(" · ") || "—"}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] font-semibold text-muted-foreground sm:hidden">
                        {p.trips} voyage{p.trips > 1 ? "s" : ""} · {fcfa(p.spent)}
                      </p>
                    </div>
                    <div className="hidden text-center sm:block">
                      <p className="text-sm font-bold">{p.trips}</p>
                      <p className="text-[11px] text-muted-foreground">voyages</p>
                    </div>
                    <div className="hidden text-right sm:block">
                      <p className="text-sm font-bold">{fcfa(p.spent)}</p>
                      <p className="text-[11px] text-muted-foreground">dernier : {p.lastTrip}</p>
                    </div>
                    <div className="flex shrink-0 gap-1.5 sm:gap-2">
                      <a
                        href={`tel:${p.phone.replace(/\s/g, "")}`}
                        className="grid size-9 place-items-center rounded-xl border border-border text-muted-foreground hover:bg-muted"
                        aria-label={`Appeler ${p.name}`}
                      >
                        <Phone className="size-4" />
                      </a>
                      <a
                        href={`https://wa.me/${p.phone.replace(/[^0-9]/g, "")}`}
                        target="_blank"
                        rel="noreferrer"
                        className="grid size-9 place-items-center rounded-xl border border-border text-success hover:bg-muted"
                        aria-label={`Écrire à ${p.name} sur WhatsApp`}
                      >
                        <MessageCircle className="size-4" />
                      </a>
                    </div>
                  </li>
                ))}
              </Fragment>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
