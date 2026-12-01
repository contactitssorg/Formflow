// Google Drive v3 helpers. Credentials come from Edge Function secrets only.

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing secret: ${name}`);
  return v;
}

export async function getAccessToken(): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env('GOOGLE_CLIENT_ID'),
      client_secret: env('GOOGLE_CLIENT_SECRET'),
      refresh_token: env('GOOGLE_REFRESH_TOKEN'),
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new Error(`Google auth failed (${res.status})`);
  const data = await res.json();
  return data.access_token as string;
}

export const rootFolderId = () => env('GOOGLE_DRIVE_FOLDER_ID');

/** Finds a sub-folder by name under parentId or creates it. */
export async function findOrCreateFolder(token: string, name: string, parentId: string): Promise<string> {
  const safe = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name='${safe}' and '${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  );
  const headers = { Authorization: `Bearer ${token}` };
  const search = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    { headers },
  );
  if (!search.ok) throw new Error(`Drive folder lookup failed (${search.status})`);
  const found = (await search.json()).files as { id: string }[];
  if (found.length > 0) return found[0].id;

  const create = await fetch('https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] }),
  });
  if (!create.ok) throw new Error(`Drive folder create failed (${create.status})`);
  return (await create.json()).id as string;
}

export interface DriveFile {
  id: string;
  webViewLink: string;
}

export async function uploadToDrive(
  token: string,
  opts: { name: string; mimeType: string; parentId: string; data: Uint8Array },
): Promise<DriveFile> {
  const boundary = `formflow-${crypto.randomUUID()}`;
  const meta = JSON.stringify({ name: opts.name, parents: [opts.parentId] });
  const enc = new TextEncoder();
  const body = new Blob([
    enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`),
    enc.encode(`--${boundary}\r\nContent-Type: ${opts.mimeType}\r\n\r\n`),
    opts.data,
    enc.encode(`\r\n--${boundary}--`),
  ]);
  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink&supportsAllDrives=true',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  if (!res.ok) throw new Error(`Drive upload failed (${res.status})`);
  return (await res.json()) as DriveFile;
}
