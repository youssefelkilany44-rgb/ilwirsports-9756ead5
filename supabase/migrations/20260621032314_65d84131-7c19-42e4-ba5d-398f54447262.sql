-- Part A: extend commission snapshot to paid LEAGUE entries (via orders table, notes='flex_entry:seasonId:divCode')

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS organizer_user_id UUID,
  ADD COLUMN IF NOT EXISTS commission_rate_bps_snapshot INT,
  ADD COLUMN IF NOT EXISTS commission_cents INT,
  ADD COLUMN IF NOT EXISTS net_to_organizer_cents INT;

CREATE INDEX IF NOT EXISTS idx_orders_organizer_paid
  ON public.orders(organizer_user_id, updated_at DESC)
  WHERE status = 'paid';

-- BEFORE INSERT/UPDATE trigger: only snapshots for flex_entry orders.
-- Parses notes='flex_entry:<seasonId>:<divCode>' → league_seasons.league_id → leagues.{organizer_user_id, commission_rate_bps}.
-- Immutability on UPDATE: locks the four snapshot columns once set.
CREATE OR REPLACE FUNCTION public.tg_orders_snapshot_commission()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_season_id UUID;
  v_league_id UUID;
  v_org UUID;
  v_rate INT;
  v_amount INT;
  v_parts TEXT[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.notes IS NOT NULL AND NEW.notes LIKE 'flex_entry:%' THEN
      v_parts := string_to_array(NEW.notes, ':');
      IF array_length(v_parts, 1) >= 2 THEN
        BEGIN
          v_season_id := v_parts[2]::UUID;
        EXCEPTION WHEN OTHERS THEN v_season_id := NULL;
        END;
        IF v_season_id IS NOT NULL THEN
          SELECT ls.league_id INTO v_league_id
          FROM public.league_seasons ls WHERE ls.id = v_season_id;
          IF v_league_id IS NOT NULL THEN
            SELECT l.organizer_user_id, COALESCE(l.commission_rate_bps, 0)
              INTO v_org, v_rate
            FROM public.leagues l WHERE l.id = v_league_id;
            IF v_org IS NOT NULL THEN
              v_amount := COALESCE(NEW.total_cents, 0);
              NEW.organizer_user_id := v_org;
              NEW.commission_rate_bps_snapshot := v_rate;
              NEW.commission_cents := FLOOR(v_amount * v_rate / 10000.0)::INT;
              NEW.net_to_organizer_cents := v_amount - NEW.commission_cents;
            END IF;
          END IF;
        END IF;
      END IF;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Lock snapshot columns once populated; allow first-time population for legacy/backfilled rows.
    IF OLD.organizer_user_id IS NOT NULL THEN
      NEW.organizer_user_id := OLD.organizer_user_id;
      NEW.commission_rate_bps_snapshot := OLD.commission_rate_bps_snapshot;
      NEW.commission_cents := OLD.commission_cents;
      NEW.net_to_organizer_cents := OLD.net_to_organizer_cents;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_orders_snapshot_commission ON public.orders;
CREATE TRIGGER trg_orders_snapshot_commission
BEFORE INSERT OR UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.tg_orders_snapshot_commission();

-- Extend organizer_earnings view: UNION confirmed tournament_registrations + paid league-entry orders.
CREATE OR REPLACE VIEW public.organizer_earnings WITH (security_invoker = on) AS
WITH all_entries AS (
  SELECT organizer_user_id,
         COALESCE(amount_cents, 0)            AS gross_cents,
         COALESCE(commission_cents, 0)        AS commission_cents,
         COALESCE(net_to_organizer_cents, 0)  AS net_cents
  FROM public.tournament_registrations
  WHERE status = 'confirmed' AND organizer_user_id IS NOT NULL
  UNION ALL
  SELECT organizer_user_id,
         COALESCE(total_cents, 0)             AS gross_cents,
         COALESCE(commission_cents, 0)        AS commission_cents,
         COALESCE(net_to_organizer_cents, 0)  AS net_cents
  FROM public.orders
  WHERE status = 'paid' AND organizer_user_id IS NOT NULL
),
paid_entries AS (
  SELECT organizer_user_id,
         SUM(gross_cents)::BIGINT      AS lifetime_gross,
         SUM(commission_cents)::BIGINT AS lifetime_commission,
         SUM(net_cents)::BIGINT        AS lifetime_net,
         COUNT(*)::INT                 AS lifetime_orders
  FROM all_entries
  GROUP BY organizer_user_id
),
payout_agg AS (
  SELECT organizer_user_id,
         SUM(CASE WHEN status='paid' THEN net_cents ELSE 0 END)::BIGINT        AS paid_out_cents,
         SUM(CASE WHEN status='pending' THEN net_cents ELSE 0 END)::BIGINT     AS pending_payout_cents,
         SUM(CASE WHEN status='in_progress' THEN net_cents ELSE 0 END)::BIGINT AS in_flight_cents
  FROM public.organizer_payouts GROUP BY organizer_user_id
)
SELECT COALESCE(e.organizer_user_id, p.organizer_user_id) AS organizer_user_id,
       COALESCE(e.lifetime_gross, 0)       AS lifetime_gross,
       COALESCE(e.lifetime_commission, 0)  AS lifetime_commission,
       COALESCE(e.lifetime_net, 0)         AS lifetime_net,
       COALESCE(e.lifetime_orders, 0)      AS lifetime_orders,
       COALESCE(p.paid_out_cents, 0)       AS paid_out_cents,
       COALESCE(p.pending_payout_cents, 0) AS pending_payout_cents,
       COALESCE(p.in_flight_cents, 0)      AS in_flight_cents,
       GREATEST(COALESCE(e.lifetime_net,0) - COALESCE(p.paid_out_cents,0) - COALESCE(p.pending_payout_cents,0) - COALESCE(p.in_flight_cents,0), 0) AS unbatched_net_cents
FROM paid_entries e FULL OUTER JOIN payout_agg p USING (organizer_user_id);

GRANT SELECT ON public.organizer_earnings TO authenticated;