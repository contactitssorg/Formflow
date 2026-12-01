# FormFlow

Form builder + response collector with Google Drive file uploads. React/Vite/Tailwind frontend, Supabase (Postgres, Auth, Edge Functions) backend, Netlify hosting.

## 1. Supabase
1. Create a project, then run `001_formflow_mvp.sql` and then `003_form_description.sql` from `supabase/migrations/` (SQL editor or `supabase db push`). If you also use the admin app, run its `002_super_admin_access.sql` between them.
2. Deploy the functions. Using the dashboard editor instead of the CLI? Paste the single-file versions from `supabase/functions-dashboard-paste/` (they have the shared code built in).
   CLI:
   ```bash
   supabase functions deploy submit-form
   supabase functions deploy upload-file
   ```
3. Set secrets (never put these in `VITE_` vars):
   ```bash
   supabase secrets set GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... \
     GOOGLE_REFRESH_TOKEN=... GOOGLE_DRIVE_FOLDER_ID=...
   ```
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically.
4. Auth → Providers: keep Email enabled (disable "Confirm email" for faster local testing if you like).

## 2. Google Drive
1. Google Cloud Console: enable **Drive API**, create an **OAuth client (Web)**, add `https://developers.google.com/oauthplayground` as a redirect URI.
2. In the OAuth Playground (gear → "Use your own OAuth credentials"), authorize scope `https://www.googleapis.com/auth/drive` and exchange for a **refresh token**.
3. Create one Drive folder ("FormFlow"), copy its ID from the URL → `GOOGLE_DRIVE_FOLDER_ID`.
   The function creates one sub-folder per form. Files stay private to the Drive account; owners open them via the link in the Responses table (signed in to that Google account).

## 3. Frontend
```bash
cp .env.example .env   # fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```
Deploy on Netlify: build `npm run build`, publish `dist`, set the two `VITE_` env vars (`netlify.toml` already handles SPA routing).

## Security notes
- Public visitors can only read `active` forms/fields. They cannot insert into `submissions`; `submit-form` re-validates every answer with the service role and enforces `profiles.max_submissions`. `profiles.max_forms` is enforced by a DB trigger.
- Clients can only update `profiles.full_name` (column-level grant), so quotas can't be self-edited.
- `upload-file` checks form is active, field is a `file` field, size and extension, and uploads server-side; the Drive refresh token never reaches the browser.

## Installable app (PWA)
`public/manifest.webmanifest`, `public/sw.js` and `public/icons/*` make FormFlow installable (Add to Home Screen / Install app). The service worker is registered only in production builds, caches the app shell for offline loading, and never caches Supabase API calls. Test it with `npm run build && npm run preview` over HTTPS or localhost.

## Sharing & embedding
In the builder, the **Share & Embed** tab gives a direct link and iframe code. Embedded forms use `/f/<slug>?embed=1`.
