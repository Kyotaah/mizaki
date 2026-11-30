-- MIZAKI signup profile rules
-- Keep existing profile data and username uniqueness intact.
alter table public.profiles
  drop constraint if exists profiles_username_check;

alter table public.profiles
  add constraint profiles_username_check
  check (char_length(username) between 3 and 20);

-- Display names can contain spaces, symbols, and emoji without a database length cap.
alter table public.profiles
  drop constraint if exists profiles_display_name_check;
