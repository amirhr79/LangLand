# Account and sync setup

The web client uses Supabase Auth, Postgres, and a private Storage bucket. The Android app can later use the same project, `user_sync_state` table, bucket, and authenticated user IDs.

## One-time Supabase setup

1. Create a Supabase project and set the Auth site URL to `https://amirhr79.github.io/LangLand/`.
2. Add that URL, plus the local development URL `http://localhost:5173/**`, to Auth's allowed redirect URLs.
3. Run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL editor.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `web/.env.local` for local development. The anon key is designed for browser use; never use a service-role key in the web app.
5. Add those same two values as GitHub Actions repository variables so the Pages build can enable sign-in.

The first version signs in by email link. It must be paired with an explicit first-sync import choice so the existing local library is never uploaded without the user's action. EPUBs in the `private-books` bucket are protected by per-user Storage policies; public catalog books can be downloaded again from the catalog.
