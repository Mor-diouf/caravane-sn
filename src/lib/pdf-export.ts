import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { groupByBoarding, type BoardingTrip } from "@/lib/boarding-groups";
import { BRAND } from "@/lib/brand";

export interface PassengerExportItem {
  name: string;
  phone: string;
  pickupStop?: string | null | undefined;
  seats?: number;
  amount?: number;
  reference?: string;
  status?: string;
  paymentStatus?: string;
}

export type ManifestTrip = BoardingTrip & { to_label: string };

const tz = { timeZone: "Africa/Dakar" } as const;
const money = (n: number) => `${n}`.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
/** Les polices de base du PDF n'ont ni flèches, ni emojis, ni espaces fines. */
const plain = (s: string) =>
  s
    .replace(/\s*[→➔]\s*/g, " - ")
    .replace(/⏰/g, "")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Liste des voyageurs d'un départ, regroupés par lieu de montée. */
export function passengerManifestPdf(trip: ManifestTrip, passengers: PassengerExportItem[]) {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const today = new Date().toLocaleString("fr-FR", {
    ...tz,
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  // 1. Header Banner (Deep Navy / Slate-900)
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 30, "F");

  // Orange brand accent bar (King-Bus)
  doc.setFillColor(249, 115, 22); // #f97316 orange-500
  doc.rect(0, 30, pageWidth, 2, "F");

  // App Title
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont("helvetica", "bold");
  doc.text(`${BRAND.name} ${BRAND.edition}`, 14, 13);

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(203, 213, 225);
  doc.text(BRAND.tagline, 14, 19);

  // Document Title
  doc.setFontSize(10.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(249, 115, 22); // orange-500
  doc.text(
    "LISTE DES VOYAGEURS",
    pageWidth - 14,
    14,
    { align: "right" }
  );

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(226, 232, 240);
  doc.text(plain(`Émis le : ${today}`), pageWidth - 14, 20, { align: "right" });

  // 2. Trajet
  const groups = groupByBoarding(passengers, trip);
  let currentY = 38;
  doc.setFillColor(248, 250, 252); // slate-50
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.roundedRect(14, currentY, pageWidth - 28, 16, 2, 2, "FD");

  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(234, 88, 12); // orange-600
  doc.text(plain(`${trip.from_label} → ${trip.to_label}`), 18, currentY + 6.5);

  const departure = new Date(trip.departure_at).toLocaleString("fr-FR", {
    ...tz,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(8.5);
  doc.text(
    plain(`Départ : ${departure}  •  ${groups.length} lieu${groups.length > 1 ? "x" : ""} de montée`),
    18,
    currentY + 12,
  );
  currentY += 22;

  // 3. KPI Summary Bar
  const totalPassengers = passengers.length;
  const totalSeats = passengers.reduce((acc, p) => acc + (p.seats || 1), 0);
  const totalAmount = passengers.reduce((acc, p) => acc + (p.amount || 0), 0);

  const kpiBoxWidth = (pageWidth - 28 - 6) / 3;
  
  // KPI 1 : Passagers
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14, currentY, kpiBoxWidth, 12, 1.5, 1.5, "F");
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);
  doc.text("Voyageurs", 18, currentY + 4.5);
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(`${totalPassengers}`, 18, currentY + 9.5);

  // KPI 2 : Places
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14 + kpiBoxWidth + 3, currentY, kpiBoxWidth, 12, 1.5, 1.5, "F");
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);
  doc.text("Places réservées", 14 + kpiBoxWidth + 7, currentY + 4.5);
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(`${totalSeats} place${totalSeats > 1 ? "s" : ""}`, 14 + kpiBoxWidth + 7, currentY + 9.5);

  // KPI 3 : Total Encaissé
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(14 + (kpiBoxWidth + 3) * 2, currentY, kpiBoxWidth, 12, 1.5, 1.5, "F");
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);
  doc.text("Total collecté", 14 + (kpiBoxWidth + 3) * 2 + 4, currentY + 4.5);
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(`${money(totalAmount)} FCFA`, 14 + (kpiBoxWidth + 3) * 2 + 4, currentY + 9.5);

  currentY += 18;

  // 4. Un tableau par lieu de montée ; son titre est répété si le tableau change de page
  let index = 0;
  for (const g of groups) {
    // Pas de titre seul en bas de page
    if (currentY > pageHeight - 45) {
      doc.addPage();
      currentY = 16;
    }
    const place = [g.city, g.place].filter(Boolean).join(" - ");
    const count = `${g.passengers.length} voyageur${g.passengers.length > 1 ? "s" : ""}, ${g.seats} place${g.seats > 1 ? "s" : ""}`;

    autoTable(doc, {
      startY: currentY,
      head: [
        [
          {
            content: plain(`${place}${g.time ? `  (${g.time})` : ""}`),
            colSpan: 4,
            styles: { fillColor: [15, 23, 42], fontSize: 9.5 },
          },
          { content: count, colSpan: 3, styles: { fillColor: [15, 23, 42], fontSize: 8.5, halign: "right" } },
        ],
        ["#", "Nom du voyageur", "Téléphone", "Réf / Billet", "Places", "Montant", "Paiement"],
      ],
      body: g.passengers.map((p) => [
        `${++index}`,
        plain(p.name),
        p.phone || "—",
        p.reference || "—",
        `${p.seats || 1}`,
        `${money(p.amount || 0)} F`,
        p.paymentStatus === "paid" || p.status === "confirmed" ? "Payé" : "En attente",
      ]),
      theme: "striped",
      rowPageBreak: "avoid",
      headStyles: {
        fillColor: [249, 115, 22], // orange-500
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: "bold",
        halign: "left",
        cellPadding: 2.2,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: [30, 41, 59],
        cellPadding: 2.2,
        overflow: "linebreak",
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      // Mêmes largeurs partout pour que les tableaux soient alignés (182 mm)
      columnStyles: {
        0: { cellWidth: 9, halign: "center" },
        1: { cellWidth: 52, fontStyle: "bold" },
        2: { cellWidth: 29 },
        3: { cellWidth: 33 },
        4: { cellWidth: 15, halign: "center" },
        5: { cellWidth: 23, halign: "right", fontStyle: "bold" },
        6: { cellWidth: 21 },
      },
      margin: { left: 14, right: 14, top: 16, bottom: 14 },
    });
    currentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }

  // 5. Pied de page
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(148, 163, 184);
    doc.text(`${BRAND.name} — Liste à garder par l'équipe pour le pointage à bord du car.`, 14, pageHeight - 6);
    doc.text(`Page ${page} / ${pages}`, pageWidth - 14, pageHeight - 6, { align: "right" });
  }

  // « sv-SE » donne AAAA-MM-JJ HH:MM
  const when = new Date(trip.departure_at).toLocaleString("sv-SE", { ...tz, dateStyle: "short", timeStyle: "short" });
  return {
    blob: doc.output("blob"),
    filename: `liste-voyageurs-${slug(`${trip.from_label} ${trip.to_label} ${when}`)}.pdf`,
  };
}
