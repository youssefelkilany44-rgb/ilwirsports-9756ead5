
-- Fill missing icons for existing sports
UPDATE public.sports SET icon = '💪' WHERE slug = 'gym-fitness' AND (icon IS NULL OR icon = '');
UPDATE public.sports SET icon = '🥾' WHERE slug = 'hiking' AND (icon IS NULL OR icon = '');
UPDATE public.sports SET icon = '🏐' WHERE slug = 'volleyball' AND (icon IS NULL OR icon = '');
UPDATE public.sports SET icon = '🏀' WHERE slug = 'netball' AND (icon IS NULL OR icon = '');
UPDATE public.sports SET icon = '🥒' WHERE slug = 'pickleball' AND (icon IS NULL OR icon = '');

-- Add new sports
INSERT INTO public.sports (name, slug, icon) VALUES
  ('Tennis', 'tennis', '🎾'),
  ('Table Tennis', 'table-tennis', '🏓'),
  ('Swimming', 'swimming', '🏊'),
  ('Padel', 'padel', '🎾'),
  ('Squash', 'squash', '🎾'),
  ('Cricket', 'cricket', '🏏'),
  ('Rugby', 'rugby', '🏉'),
  ('Boxing', 'boxing', '🥊'),
  ('MMA', 'mma', '🥋'),
  ('Archery', 'archery', '🏹'),
  ('Equestrian', 'equestrian', '🏇'),
  ('Golf', 'golf', '⛳'),
  ('Bowling', 'bowling', '🎳'),
  ('Skating', 'skating', '⛸️'),
  ('Martial Arts', 'martial-arts', '🥋'),
  ('Yoga', 'yoga', '🧘'),
  ('Climbing', 'climbing', '🧗'),
  ('Surfing', 'surfing', '🏄'),
  ('Skateboarding', 'skateboarding', '🛹'),
  ('Esports', 'esports', '🎮')
ON CONFLICT (slug) DO NOTHING;
