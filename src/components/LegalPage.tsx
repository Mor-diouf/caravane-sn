import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { BRAND } from "@/lib/brand";

/** Mise en page commune des pages Confidentialité et Conditions d'utilisation. */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#F3F4F6]">
      <header className="bg-kb-ink px-5 pb-10 pt-6 text-white">
        <div className="mx-auto max-w-2xl">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-2xl bg-white/10 px-3 py-2 text-xs font-semibold"
          >
            <ArrowLeft className="size-4" /> Retour à l'accueil
          </Link>
          <h1 className="mt-6 text-2xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-kb-mute">
            {BRAND.name} · mise à jour le {updated}
          </p>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 py-8">
        <article className="space-y-6 rounded-[20px] bg-white p-5 text-[14px] leading-relaxed text-[#2A2D36] sm:p-7 [&_h2]:text-base [&_h2]:font-extrabold [&_h2]:text-[#121317] [&_li]:ml-5 [&_li]:list-disc [&_ul]:mt-2 [&_ul]:space-y-1.5">
          {children}
        </article>
        <p className="mt-6 text-center text-xs text-[#5B6070]">
          <Link to="/confidentialite" className="font-semibold underline">
            Confidentialité
          </Link>
          {" · "}
          <Link to="/conditions" className="font-semibold underline">
            Conditions d'utilisation
          </Link>
        </p>
      </main>
    </div>
  );
}

export function ContactLine() {
  return (
    <p>
      Par téléphone ou WhatsApp au <b>{BRAND.phoneDisplay}</b>, ou auprès de nos agences.
    </p>
  );
}
