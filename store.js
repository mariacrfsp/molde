// Where pieces are kept.
// With SUPABASE_URL and SUPABASE_KEY filled in: accounts (sign in with Google), pieces and photos in the cloud.
// Without them: everything stays in this browser (localStorage), and there are no accounts.

export const SUPABASE_URL = 'https://oyveddsuwsboptnkolgy.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_H_zlY0FASb4JBC9JqVlDCQ_DL7JYF5a'; // public by design

export const CLOUD = Boolean(SUPABASE_URL && SUPABASE_KEY);

const PROJECTS_KEY = 'molde.pieces.v2';
const SETTINGS_KEY = 'molde.settings.v2';

export const uid = () =>
  crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => ((Math.random() * 16) | 0).toString(16));

let sb = null; // the Supabase client
let user = null; // the signed-in user

/* ---------- start and accounts ---------- */

export async function init() {
  if (!CLOUD) return null;
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } });
  const { data } = await sb.auth.getSession(); // also finishes a Google sign-in that just came back
  user = data.session?.user || null;
  sb.auth.onAuthStateChange((_e, session) => {
    user = session?.user || null;
  });
  return user;
}

export const currentUser = () => user;
export const userName = () => user?.user_metadata?.display_name || user?.user_metadata?.full_name || user?.user_metadata?.name || '';

// The profile: name, email (only shown to the person) and the picture they chose (one of their pieces).
export function profile() {
  if (!CLOUD) {
    const s = loadSettings();
    return { name: s.maker || '', email: '', avatar: s.avatar || '' };
  }
  if (!user) return null;
  const m = user.user_metadata || {};
  return { name: userName(), email: user.email || '', avatar: m.avatar_piece || '' };
}

export async function updateProfile({ name, avatar }) {
  if (!CLOUD) {
    const s = loadSettings();
    if (name !== undefined) s.maker = name;
    if (avatar !== undefined) s.avatar = avatar;
    saveSettings(s);
    return;
  }
  const data = {};
  if (name !== undefined) data.display_name = name;
  if (avatar !== undefined) data.avatar_piece = avatar;
  const { data: res, error } = await sb.auth.updateUser({ data });
  if (error) throw error;
  user = res.user;
}

export async function signIn() {
  if (!sb) return;
  await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
}

export async function signOut() {
  if (!sb) return;
  await sb.auth.signOut();
  user = null;
}

/* ---------- pieces ---------- */

// Columns the database needs to search on; everything else lives in "data".
function toRow(p) {
  const { id, public: isPublic, source, waitEndsAt, waitLabel, title, completedAt, broken, archived, ...rest } = p;
  return {
    id,
    public: Boolean(isPublic),
    source: source || 'molde',
    wait_ends_at: waitEndsAt ? new Date(waitEndsAt).toISOString() : null,
    wait_label: waitLabel || null,
    title: title || null,
    completed_at: completedAt ? new Date(completedAt).toISOString() : null,
    broken: Boolean(broken),
    archived: Boolean(archived),
    data: rest,
  };
}
function fromRow(r) {
  return {
    ...r.data,
    id: r.id,
    userId: r.user_id,
    public: r.public,
    source: r.source,
    waitEndsAt: r.wait_ends_at ? Date.parse(r.wait_ends_at) : null,
    waitLabel: r.wait_label,
    title: r.title,
    completedAt: r.completed_at ? Date.parse(r.completed_at) : null,
    broken: r.broken,
    archived: r.archived,
  };
}

function localList() {
  try {
    return JSON.parse(localStorage.getItem(PROJECTS_KEY)) || [];
  } catch {
    return [];
  }
}
function localSave(list) {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    console.warn('Could not save (storage may be full):', e);
    return false;
  }
}

// My pieces, newest first.
export async function myPieces() {
  if (!CLOUD) return localList();
  if (!sb || !user) return [];
  const { data, error } = await sb.from('pieces').select('*').eq('user_id', user.id).order('created_at', { ascending: false });
  if (error) throw error;
  return data.map(fromRow);
}

// Pieces people chose to show on the home page.
export async function publicPieces() {
  if (!CLOUD) return localList().filter((p) => p.public);
  if (!sb) return [];
  const { data, error } = await sb.from('pieces').select('*').eq('public', true).order('created_at', { ascending: false }).limit(60);
  if (error) {
    console.warn(error);
    return [];
  }
  return data.map(fromRow);
}

export async function getPiece(id) {
  if (!CLOUD) return localList().find((p) => p.id === id) || null;
  if (!sb) return null;
  const { data, error } = await sb.from('pieces').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? fromRow(data) : null;
}

export async function savePiece(p) {
  if (!CLOUD) {
    const list = localList();
    const i = list.findIndex((x) => x.id === p.id);
    if (i >= 0) list[i] = p;
    else list.unshift(p);
    return localSave(list);
  }
  if (!user) throw new Error('Not signed in');
  const row = toRow(p);
  // a new wait: the email for it has not been sent yet
  if (p._resetNotify) {
    row.notified_at = null;
    delete p._resetNotify;
  }
  delete row.data._resetNotify;
  const { error } = await sb.from('pieces').upsert(row);
  if (error) throw error;
  return true;
}

export async function deletePiece(id) {
  if (!CLOUD) return localSave(localList().filter((p) => p.id !== id));
  const { error } = await sb.from('pieces').delete().eq('id', id);
  if (error) throw error;
  return true;
}

export const isMine = (p) => !CLOUD || Boolean(user && p.userId === user.id);

/* ---------- images and files ---------- */

function dataUrlToBlob(url) {
  const [head, b64] = url.split(',');
  const type = head.match(/data:([^;]+)/)[1];
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}

// Keeps an image (data URL) or a file and returns the address to show it.
// In the cloud it goes to the "photos" bucket, in a folder named after the user.
export async function keepFile(pieceId, dataUrlOrFile, name) {
  if (!CLOUD) {
    if (typeof dataUrlOrFile === 'string') return dataUrlOrFile;
    return await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = rej;
      fr.readAsDataURL(dataUrlOrFile);
    });
  }
  const blob = typeof dataUrlOrFile === 'string' ? dataUrlToBlob(dataUrlOrFile) : dataUrlOrFile;
  const ext = (blob.type.split('/')[1] || 'bin').replace('jpeg', 'jpg');
  const path = `${user.id}/${pieceId}/${name || Date.now()}.${ext}`;
  const { error } = await sb.storage.from('photos').upload(path, blob, { upsert: true, contentType: blob.type });
  if (error) throw error;
  return sb.storage.from('photos').getPublicUrl(path).data.publicUrl;
}

/* ---------- small settings in this browser ---------- */

export function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn(e);
  }
}
