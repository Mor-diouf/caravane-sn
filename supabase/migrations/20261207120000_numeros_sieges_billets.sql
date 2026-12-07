-- ============================================================
-- Billets : numéro de siège lisible
--
-- Jusqu'ici, un billet enregistrait l'identifiant interne du siège
-- (ex. "id_k3j9x2a") au lieu de son numéro (ex. "12"). Le serveur
-- enregistre désormais le numéro ; ce script corrige les billets
-- déjà émis, d'après le plan du bus de leur caravane.
--
-- Sans risque : seuls les billets dont la valeur correspond à un
-- identifiant de siège du plan sont modifiés. Peut être rejoué.
-- ============================================================

update public.tickets t
set seat_number = s.seat ->> 'number'
from public.bookings b
join public.caravans c on c.id = b.caravan_id
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(c.layout -> 'seats') = 'array' then c.layout -> 'seats' else '[]'::jsonb end
) as s(seat)
where t.booking_id = b.id
  and t.seat_number is not null
  and s.seat ->> 'id' = t.seat_number
  and coalesce(s.seat ->> 'number', '') <> '';
