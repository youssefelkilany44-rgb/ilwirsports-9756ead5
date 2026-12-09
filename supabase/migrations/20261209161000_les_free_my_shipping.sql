-- LES: free delivery across Malaysia (all regions incl. East Malaysia).
-- Sets the Malaysia row to rate 0 and clears the free-above threshold.
UPDATE public.les_shipping_rates
SET rate_cents = 0,
    free_above_cents = NULL
WHERE region = 'MY';
