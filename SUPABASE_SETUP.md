# Shared accounts and videos

Supabase provides shared sign-in, profiles, video uploads, and saved editor projects. The site also works in local-only mode when Supabase is not configured.

1. Create a Supabase project and enable email/password sign-in with email confirmation.
2. Put the project URL and public anon key in `supabase-config.js`. Never put a service-role key there.
3. From a terminal at the repository root, apply the database migrations:

   ```sh
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```

`db push` leaves shared accounts, profiles, videos, saved projects, and the public video-storage bucket enabled. It removes the old governance tables. There is no election scheduler, moderation service, Edge Function, or service-role key to configure.

Before using a production project, set its site URL and allowed redirect URLs in Supabase Auth and test account confirmation, login, video upload/playback, and project saving.
