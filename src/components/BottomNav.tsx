import { Link } from "@tanstack/react-router";
import { Home, TicketCheck, MessageCircle, User } from "lucide-react";

const item =
  "group flex flex-col items-center gap-1 px-2 py-1 text-[11px] font-bold text-muted-foreground transition-colors data-[status=active]:font-extrabold data-[status=active]:text-foreground";
const pill =
  "grid h-7 w-11 place-items-center rounded-full transition-colors group-data-[status=active]:bg-kb-yellow group-data-[status=active]:text-kb-ink";

export function BottomNav() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto grid max-w-lg grid-cols-4 px-2 py-1.5 lg:max-w-2xl">
        <li>
          <Link to="/" activeOptions={{ exact: true }} className={item}>
            <span className={pill}>
              <Home className="size-5" />
            </span>
            <span className="truncate">Accueil</span>
          </Link>
        </li>
        <li>
          <Link to="/billets" className={item}>
            <span className={pill}>
              <TicketCheck className="size-5" />
            </span>
            <span className="truncate">Mes billets</span>
          </Link>
        </li>
        <li>
          <a
            href="https://wa.me/221781880102?text=Bonjour%20King-Bus,%20je%20souhaite%20r%C3%A9server%20un%20trajet"
            target="_blank"
            rel="noreferrer"
            className={item}
          >
            <span className={pill}>
              <MessageCircle className="size-5 text-emerald-600" />
            </span>
            <span className="truncate">WhatsApp</span>
          </a>
        </li>
        <li>
          <Link to="/profil" className={item}>
            <span className={pill}>
              <User className="size-5" />
            </span>
            <span className="truncate">Compte</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}
