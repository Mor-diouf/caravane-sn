import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/integrations/supabase/config";

let _publicClient: SupabaseClient<Database> | null = null;

/** Publishable-key client for public (anon) reads inside server functions. */
export function createPublicClient() {
  if (_publicClient) return _publicClient;

  // Valeurs fixes : les variables d'environnement de Vercel pointaient vers un ancien projet.
  const url = SUPABASE_URL;
  const key = SUPABASE_PUBLISHABLE_KEY;

  _publicClient = createClient<Database>(url, key, {
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return _publicClient;
}
