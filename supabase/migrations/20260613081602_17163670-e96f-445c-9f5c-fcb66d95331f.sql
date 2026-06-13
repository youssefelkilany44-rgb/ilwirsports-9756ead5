
INSERT INTO public.achievements (code, title, description, category, threshold_amount, icon, tier) VALUES
  ('rank_top_100', 'Rising Star', 'Reach Top 100 on the global XP leaderboard', 'leadership', 100, 'star', 'bronze'),
  ('rank_top_10',  'Top 10',      'Reach Top 10 on the global XP leaderboard',  'leadership', 10,  'trophy', 'silver'),
  ('rank_top_3',   'Podium',      'Reach Top 3 on the global XP leaderboard',   'leadership', 3,   'medal',  'gold'),
  ('rank_top_1',   'Crown',       'Reach #1 on the global XP leaderboard',      'leadership', 1,   'crown',  'platinum')
ON CONFLICT (code) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  tier = EXCLUDED.tier,
  icon = EXCLUDED.icon,
  threshold_amount = EXCLUDED.threshold_amount;
