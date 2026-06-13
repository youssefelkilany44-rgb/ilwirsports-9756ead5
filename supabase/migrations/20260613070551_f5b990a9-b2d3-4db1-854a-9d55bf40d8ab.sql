
ALTER TABLE public.achievements ADD COLUMN IF NOT EXISTS tier text;
ALTER TABLE public.achievements DROP CONSTRAINT IF EXISTS achievements_tier_check;
ALTER TABLE public.achievements ADD CONSTRAINT achievements_tier_check CHECK (tier IS NULL OR tier IN ('bronze','silver','gold','platinum'));

INSERT INTO public.achievements (code, title, description, category, threshold_amount, icon, tier) VALUES
-- Sessions (activity)
('sess_first_steps','First Steps','Attend your first session.','activity',1,'footprints','bronze'),
('sess_regular','Regular','Attend 10 sessions.','activity',10,'calendar-check','bronze'),
('sess_dedicated','Dedicated','Attend 50 sessions.','activity',50,'flame','silver'),
('sess_legend','Legend','Attend 100 sessions.','activity',100,'trophy','platinum'),
('sess_night_owl','Night Owl','Attend 5 late-night sessions (9pm+).','activity',5,'moon','silver'),
-- Hosting (leadership)
('host_first','First Host','Host your first session.','leadership',1,'flag','bronze'),
('host_rising','Rising Host','Host 10 sessions.','leadership',10,'sparkles','silver'),
('host_builder','Community Builder','Host 50 sessions.','leadership',50,'users','gold'),
('host_hall_of_fame','Hall of Fame','Host 100 sessions.','leadership',100,'crown','platinum'),
('host_packed_house','Packed House','Host a session with 20+ attendees.','leadership',20,'users-round','gold'),
-- Social (brotherhood)
('soc_seed','Social Seed','Invite your first player.','brotherhood',1,'seedling','bronze'),
('soc_network','Network Effect','Invite 10 players.','brotherhood',10,'share-2','silver'),
('soc_viral','Viral','Invite 50 players.','brotherhood',50,'rocket','gold'),
('soc_leader','Community Leader','Refer 100 players.','brotherhood',100,'megaphone','platinum'),
('soc_club_founder','Club Founder','Create a club.','brotherhood',1,'castle','gold'),
('soc_club_member5','Club Member','Join 5 clubs.','brotherhood',5,'handshake','silver'),
-- Competitive (leadership)
('comp_first_victory','First Victory','Win your first tournament.','leadership',1,'medal','silver'),
('comp_champion','Champion','Win 5 tournaments.','leadership',5,'trophy','gold'),
('comp_mvp_1','MVP','Earn your first MVP vote.','leadership',1,'star','silver'),
('comp_star_player','Star Player','Earn 10 MVP votes.','leadership',10,'stars','gold'),
('comp_league_winner','League Winner','Win a league season.','leadership',1,'crown','platinum'),
-- Streak (consistency)
('streak_3','On Fire','Hit a 3-day streak.','consistency',3,'flame','bronze'),
('streak_7','Unstoppable','Hit a 7-day streak.','consistency',7,'flame','silver'),
('streak_14','Unbreakable','Hit a 14-day streak.','consistency',14,'shield','gold'),
('streak_30','Immortal','Hit a 30-day streak.','consistency',30,'infinity','platinum'),
-- Deen (barakah)
('deen_dawn_breaker','Dawn Breaker','Attend a Fajr-window session.','barakah',1,'sun','silver'),
('deen_rain_or_shine','Rain or Shine','Attend an outdoor session in the rain.','barakah',1,'cloud-rain','gold'),
('deen_spiritual_athlete','Spiritual Athlete','Complete the core Deen features.','barakah',1,'heart','platinum')
ON CONFLICT (code) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  threshold_amount = EXCLUDED.threshold_amount,
  icon = EXCLUDED.icon,
  tier = EXCLUDED.tier;
