-- Allow platform admins to moderate any post (for the Mod center).
create policy "posts_moderate_admin" on public.posts
  for update using (public.is_admin());

-- Allow platform admins to moderate any comment (for the Mod center).
create policy "comments_moderate_admin" on public.comments
  for update using (public.is_admin());