/**
 * Enregistrement d'un fichier préparé par le site (liste PDF, billet, CSV).
 *
 * Navigateur : téléchargement classique. Application Android : la vue web
 * ignore ces téléchargements, le fichier passe donc par le module natif
 * « FileSaver » (version 1.5 et plus), qui l'écrit dans Téléchargements.
 * Le message de réussite n'apparaît que si le fichier est vraiment enregistré.
 */
import { toast } from "sonner";

type FileSaverPlugin = {
  save: (file: { filename: string; mimeType: string; data: string }) => Promise<{ uri: string }>;
  open: (file: { uri: string; mimeType: string }) => Promise<void>;
};

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  Plugins?: { FileSaver?: FileSaverPlugin };
};

function toBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Enregistre le fichier et prévient l'utilisateur. Renvoie true si c'est fait. */
export async function saveFile(blob: Blob, filename: string, successTitle: string): Promise<boolean> {
  const mimeType = blob.type.split(";")[0] || "application/octet-stream";
  const cap = (window as { Capacitor?: CapacitorGlobal }).Capacitor;

  if (!cap?.isNativePlatform?.()) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Laisser au navigateur le temps de lire le fichier avant de le libérer
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast.success(successTitle, { description: "Le fichier est dans vos téléchargements." });
    return true;
  }

  const plugin = cap.Plugins?.FileSaver;
  if (!plugin) {
    toast.error("Fichier non enregistré", {
      description:
        "Cette version de l'application ne peut pas enregistrer de fichiers. Installez la dernière version, ou ouvrez le site dans Chrome.",
      duration: 10_000,
    });
    return false;
  }

  try {
    const { uri } = await plugin.save({ filename, mimeType, data: await toBase64(blob) });
    toast.success(successTitle, {
      description: "Le fichier est dans le dossier Téléchargements du téléphone.",
      duration: 12_000,
      action: {
        label: "Ouvrir",
        onClick: () => {
          plugin.open({ uri, mimeType }).catch((error: { code?: string }) =>
            toast.error(
              error?.code === "NO_VIEWER"
                ? "Aucune application du téléphone ne sait ouvrir ce fichier."
                : "Impossible d'ouvrir le fichier. Cherchez-le dans Téléchargements.",
            ),
          );
        },
      },
    });
    return true;
  } catch (error) {
    console.warn("Enregistrement du fichier impossible :", error);
    toast.error("Fichier non enregistré", {
      description:
        (error as { code?: string })?.code === "PERMISSION_DENIED"
          ? "Autorisez l'accès au stockage pour enregistrer le fichier."
          : "Vérifiez l'espace libre du téléphone puis réessayez.",
    });
    return false;
  }
}
