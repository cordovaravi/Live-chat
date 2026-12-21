-- Rebrand: from gaming-only to teachers and content creators.
-- The table keeps its old name (games) and columns (game_slug, main_game) to avoid a risky rename;
-- in the product these are "categories".

insert into games (slug, name, sort) values
  ('live-classes', 'Live classes', 1),
  ('exam-prep', 'Exam prep', 2),
  ('coding', 'Coding & tech', 3),
  ('languages', 'Languages', 4),
  ('music', 'Music', 5),
  ('art-design', 'Art & design', 6),
  ('cooking', 'Cooking', 7),
  ('fitness', 'Fitness & yoga', 8),
  ('business', 'Business & money', 9),
  ('gaming', 'Gaming', 10),
  ('talk', 'Talk & Q&A', 11)
on conflict (slug) do update set name = excluded.name, sort = excluded.sort;

-- Fold the old per-game categories into one "Gaming" category.
update streams set game_slug = 'gaming'
  where game_slug in ('bgmi', 'free-fire', 'valorant', 'gta-v', 'minecraft', 'cod-mobile', 'chess');
update profiles set main_game = 'gaming'
  where main_game in ('bgmi', 'free-fire', 'valorant', 'gta-v', 'minecraft', 'cod-mobile', 'chess');
update streams set game_slug = 'talk' where game_slug = 'just-chatting';
update profiles set main_game = 'talk' where main_game = 'just-chatting';
delete from games where slug in ('bgmi', 'free-fire', 'valorant', 'gta-v', 'minecraft', 'cod-mobile', 'chess', 'just-chatting');
