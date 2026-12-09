-- Announces the installable app (and the avatar shop) as a major site update, so every traveller sees the pop-up once
-- and it lists under What's new. The pop-up offers Install (or the iPhone hint) because the text mentions installing,
-- and hides it inside the installed app. Needs 20261209000000_site_updates.sql. Safe to run twice.
insert into public.site_updates (level, title, body)
select 'major', 'Traveller is now an app',
  E'Install Traveller to open it from your home screen, and turn on alerts so you hear when friends vote, invite you or your itinerary is ready.\n\nAlso new: dress up your avatar! Earn coins by adding places, photos, ratings and check-ins, then spend them in the avatar shop.\n\nYou can turn alerts on or off any time in Profile, under App and alerts.'
where not exists (select 1 from public.site_updates where title = 'Traveller is now an app');
