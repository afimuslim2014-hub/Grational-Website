# Supabase setup

The site stays in local-only mode until a Supabase project is configured. The browser uses only the project URL and public anon key; never put a service-role key in `supabase-config.js`.

## 1. Configure the project

1. Create a Supabase project and enable email/password sign-in with email confirmation.
2. Copy the project URL and public anon key into `supabase-config.js`.
3. From a terminal opened at the repository root, log in, link the project, and apply the migration:

   ```sh
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```

   The link command asks for the database password you set when creating the project. Enter it in your terminal; never send it in chat. `db push` applies the migration file directly, avoiding a large copy/paste into the dashboard. The migration creates the schema, policies, and public `videos` storage bucket.
4. Deploy the moderation function:

   ```sh
   npx supabase functions deploy moderation-action
   ```

5. To deliver moderation warning emails, configure a verified sending domain in Resend, then set the function secrets:

   ```sh
   npx supabase secrets set RESEND_API_KEY=YOUR_RESEND_API_KEY MODERATION_FROM_EMAIL=moderation@example.com
   ```

## 2. Enable scheduled elections

In the repository's GitHub Actions settings, enable Actions and add these repository secrets:

- `SUPABASE_URL`: the project URL
- `SUPABASE_SERVICE_ROLE_KEY`: the project's service-role key

The election scheduler workflow runs daily and can also be started manually. The first moderator and staff elections open automatically when 10 verified, active accounts exist. The very first account may optionally claim the setup Owner role; after email verification, that Owner can start the elections early. The Owner cannot moderate accounts or edit the database and remains in office until recalled. Current staff can start a five-week private recall ballot; ten yes votes remove the Owner and open a staff-only replacement election, with one week for nominations and five weeks for voting.

The site counts active signed-in accounts with a heartbeat in the last 45 seconds. Admission is limited to 10,000 accounts; multiple sessions for one account count as one active user. When full, the site blocks the signed-in user interface and offers a retry.

## 3. Verify before launch

- Set the production site URL and allowed redirect URLs in Supabase Auth.
- Test account confirmation, login, public upload/playback, reporting, election voting, staff edits, and moderator actions with separate accounts.
- Test warning delivery after Resend is configured. Without it, warning actions are rejected instead of silently recorded as sent.
- If an action is interrupted, its report may remain `processing`; staff should check the moderation action log before returning it to `in_review`.
- Review the Terms and Community Guidelines for the actual service and applicable local law before launch.

The service-role key is needed only by the scheduled GitHub Action and the server-side moderation function. Keep it out of browser files, commits, and client-side logs.
