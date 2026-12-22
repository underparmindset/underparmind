// Read-only client for the USGA Golfer Product Access (GPA) API, plus the sync
// that copies a connected player's rounds into ImportedRound.
//
// Secrets: USGA_API_EMAIL, USGA_API_PASSWORD, and USGA_API_ENV (sandbox, staging
// or production; sandbox when unset). This app never posts scores to USGA.

const SERVERS: Record<string, string> = {
  sandbox: 'https://app-sandbox.hcp2020.com/api/v1',
  staging: 'https://api-uat.ghin.com/api/v1',
  production: 'https://api.ghin.com/api/v1',
};

const PER_PAGE = 100;
const MAX_PAGES = 10;
const HISTORY_DAYS = 365;

export function usgaEnv(): string {
  const env = (Deno.env.get('USGA_API_ENV') || 'sandbox').trim().toLowerCase();
  if (!SERVERS[env]) throw new Error('USGA_API_ENV must be sandbox, staging or production');
  return env;
}

export function usgaConfigured(): boolean {
  return Boolean(Deno.env.get('USGA_API_EMAIL') && Deno.env.get('USGA_API_PASSWORD'));
}

// The test servers hold made-up golfers, so only admins may connect to them.
export function usgaAvailableTo(user: any): boolean {
  return usgaConfigured() && (usgaEnv() === 'production' || user?.role === 'admin');
}

// Tokens last 12 hours; a warm function reuses its token until USGA rejects it.
let session: { token: string; userId: string } | null = null;

async function login() {
  const res = await fetch(`${SERVERS[usgaEnv()]}/users/login.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      user: { email: Deno.env.get('USGA_API_EMAIL'), password: Deno.env.get('USGA_API_PASSWORD'), remember_me: 'true' },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.token) throw new Error(`USGA login failed (${res.status})`);
  session = { token: data.token, userId: String(data.user?.id ?? '') };
  return session;
}

async function usga(method: string, path: string, body?: unknown): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const { token } = session || await login();
    const res = await fetch(`${SERVERS[usgaEnv()]}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 401 && attempt === 0) {
      session = null;
      continue;
    }
    // The path is left out of errors because it holds the Handicap ID.
    if (!res.ok) throw new Error(`USGA ${method} ${path.split('?')[0].replace(/\d{4,}/g, '#')} failed (${res.status})`);
    return res.status === 204 ? null : await res.json();
  }
}

const sameId = (a: unknown, b: string) => String(a ?? '').replace(/^0+/, '') === b;
const letters = (v: unknown) => String(v ?? '').normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');

// The active golfer with this Handicap ID, only when the last name matches too.
export async function findGolfer(golferId: string, lastName: string) {
  const query = new URLSearchParams({ golfer_id: golferId, last_name: lastName, status: 'Active', per_page: '25', page: '1' });
  const data = await usga('GET', `/golfers/search.json?${query}`);
  const golfer = (data?.golfers || []).find((g: any) =>
    sameId(g.ghin, golferId) && letters(g.last_name) && letters(g.last_name) === letters(lastName));
  if (!golfer) return null;
  return {
    email: String(golfer.email || '').trim().toLowerCase(),
    name: [golfer.first_name, golfer.last_name].filter(Boolean).join(' '),
    lastName: String(golfer.last_name),
  };
}

// Asks USGA to email the golfer for permission.
export const requestAccess = (golferId: string, email: string) =>
  usga('POST', `/users/golfers/${golferId}/request_golfer_product_access.json`, { email });

export const revokeAccess = (golferId: string) =>
  usga('DELETE', `/users/golfers/${golferId}/revoke_golfer_product_access.json`);

// 'approved', 'pending', 'inactive', or null when USGA lists no request.
export async function accessStatus(golferId: string): Promise<string | null> {
  const data = await usga('GET', `/users/accesses.json?golfer_ids=${golferId}&page=1&per_page=100`);
  const row = (data?.golfers || []).find((g: any) => sameId(g.golfer?.id, golferId));
  return row?.user_access?.gpa_status ? String(row.user_access.gpa_status).toLowerCase() : null;
}

// Test servers send no approval email, so testers approve through the API.
export async function approveOnTestServer(golferId: string) {
  if (usgaEnv() === 'production') throw new Error('Not available in production');
  const { userId } = session || await login();
  return usga('POST', `/users/${userId}/golfers/${golferId}/update_golfer_product_access_status.json?gpa_status=approved`);
}

async function fetchScores(golferId: string): Promise<any[]> {
  const from = new Date(Date.now() - HISTORY_DAYS * 864e5).toISOString().slice(0, 10);
  const scores: any[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const query = new URLSearchParams({
      golfer_id: golferId, from_date_played: from, include_9_holes: 'true', include_hole_details: 'true',
      per_page: String(PER_PAGE), page: String(page),
    });
    const data = await usga('GET', `/scores/search.json?${query}`);
    const batch = data?.Scores ?? data?.scores;
    if (!Array.isArray(batch)) throw new Error('USGA returned scores in an unexpected format');
    scores.push(...batch);
    if (batch.length < PER_PAGE) return scores;
  }
  throw new Error('USGA returned more scores than expected');
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  return Number.isFinite(Number(v)) ? Number(v) : null;
};
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

// USGA score -> ImportedRound fields, or null for entries that aren't a round
// the player played (penalty, combined and deleted scores).
export function toImportedRound(score: any) {
  const type = String(score?.score_type || '').toUpperCase();
  const date = String(score?.played_at || '').slice(0, 10);
  const adjusted = num(score?.adjusted_gross_score);
  if (!score?.id || adjusted === null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (score.status === 'Deleted' || score.penalty === true || type === 'P' || type === 'C') return null;

  const holesPlayed = num(score.number_of_played_holes) || num(score.number_of_holes) || 18;
  const strokes = (h: any) => num(h.raw_score) || num(h.adjusted_gross_score) || 0;
  const played = (Array.isArray(score.hole_details) ? score.hole_details : []).filter((h: any) =>
    h && h.x_hole !== true && strokes(h) > 0 && h.hole_number >= 1 && h.hole_number <= 18);
  const complete = played.length > 0 && played.length === holesPlayed;

  const perHole = <T>(empty: T, pick: (h: any) => T): T[] => {
    const card = Array<T>(18).fill(empty);
    for (const h of played) card[h.hole_number - 1] = pick(h);
    return card;
  };

  // USGA defaults a missing fairway or green to false. Only count them when the
  // golfer recorded that stat somewhere in the round; otherwise it is unknown.
  const every = (field: string) => complete && played.every((h: any) => num(h[field]) !== null);
  const hasPars = every('par');
  const hasPutts = every('putts');
  const hasFairways = complete && hasPars && played.some((h: any) => h.fairway_hit === true || num(h.drive_accuracy) !== null);
  const hasGreens = complete && (hasPutts || played.some((h: any) => h.gir_flag === true || num(h.approach_shot_accuracy) !== null));
  const driving = played.filter((h: any) => Number(h.par) >= 4);
  const adjustments = (Array.isArray(score.adjustments) ? score.adjustments : []).map((a: any) => num(a?.value)).filter((v: number | null) => v);

  return {
    score_id: String(score.id),
    course_name: String(score.course_display_value || [score.facility_name, score.course_name].filter(Boolean).join(' - ') || 'Unknown course').slice(0, 200),
    date,
    round_type: type === 'T' ? 'Tournament' : 'Casual',
    holes_played: holesPlayed,
    hole_pars: complete && hasPars ? perHole(0, (h) => Number(h.par)) : [],
    hole_scores: complete ? perHole(0, strokes) : [],
    hole_fir: hasFairways ? perHole(false, (h) => h.fairway_hit === true) : [],
    hole_gir: hasGreens ? perHole(false, (h) => h.gir_flag === true) : [],
    hole_putts: hasPutts ? perHole(0, (h) => Number(h.putts)) : [],
    total_score: complete ? sum(played.map(strokes)) : adjusted,
    total_par: hasPars ? sum(played.map((h: any) => Number(h.par))) : null,
    total_putts: hasPutts ? sum(played.map((h: any) => Number(h.putts))) : null,
    fir_count: hasFairways ? driving.filter((h: any) => h.fairway_hit === true).length : null,
    fir_total: hasFairways ? driving.length : null,
    gir_count: hasGreens ? played.filter((h: any) => h.gir_flag === true).length : null,
    adjusted_gross_score: adjusted,
    score_type: String(score.score_type_display_full || score.score_type_display_short || type),
    tee_name: String(score.tee_name || ''),
    course_rating: num(score.course_rating),
    slope_rating: num(score.slope_rating),
    // USGA display rule: under 18 holes, show the scaled-up differential.
    score_differential: holesPlayed < 18 ? num(score.adjusted_scaled_up_differential) : num(score.differential),
    pcc: num(score.pcc ?? score.PCC),
    adjustment: adjustments.length ? sum(adjustments) : null,
    used_in_index: score.used === true,
    under_review: score.status === 'UnderReview',
  };
}

const RATINGS = ['calm_rating', 'routine_pct', 'reset_rating', 'focus6_rating'];
const isRated = (r: any) => RATINGS.some((k) => r[k] !== null && r[k] !== undefined);

async function allRounds(svc: any, playerId: string): Promise<any[]> {
  const rows: any[] = [];
  for (let skip = 0; ; skip += 500) {
    const page = await svc.ImportedRound.filter({ player_id: playerId }, '-date', 500, skip);
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

async function inBatches<T>(items: T[], run: (item: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += 10) await Promise.all(items.slice(i, i + 10).map(run));
}

export async function deleteImportedRounds(svc: any, playerId: string) {
  await inBatches(await allRounds(svc, playerId), (r) => svc.ImportedRound.delete(r.id));
}

// Checks the golfer's permission with USGA, then refreshes their rounds.
// Returns the link's new status. Throws, changing no rounds, if USGA fails.
export async function syncLink(svc: any, link: any): Promise<string> {
  if (!link.verified_at) throw new Error('Link is not verified');
  await svc.UsgaLink.update(link.id, { last_attempt_at: new Date().toISOString() });

  const access = await accessStatus(link.golfer_id);
  if (access === 'inactive') {
    // The golfer withdrew permission, or their club membership ended.
    await deleteImportedRounds(svc, link.player_id);
    await svc.UsgaLink.update(link.id, { status: 'inactive' });
    return 'inactive';
  }
  if (access !== 'approved') return link.status;

  const scores = await fetchScores(link.golfer_id);
  const fresh = new Map(scores.map(toImportedRound).filter(Boolean).map((r: any) => [r.score_id, r]));

  // One row per score. If two syncs overlapped, keep the row with ratings.
  const current = new Map<string, any>();
  const remove: any[] = [];
  for (const row of await allRounds(svc, link.player_id)) {
    const twin = current.get(row.score_id);
    if (!twin) current.set(row.score_id, row);
    else if (isRated(row) && !isRated(twin)) { remove.push(twin); current.set(row.score_id, row); }
    else remove.push(row);
  }

  // Scores deleted at USGA. An empty reply is not trusted to clear everything.
  const windowStart = new Date(Date.now() - (HISTORY_DAYS - 1) * 864e5).toISOString().slice(0, 10);
  if (scores.length > 0) {
    for (const row of current.values()) {
      if (!fresh.has(row.score_id) && row.date >= windowStart) remove.push(row);
    }
  }

  const create: any[] = [];
  const update: any[] = [];
  for (const round of fresh.values()) {
    const row = current.get(round.score_id);
    if (!row) create.push({ ...round, player_id: link.player_id });
    else if (Object.keys(round).some((k) => JSON.stringify(round[k]) !== JSON.stringify(row[k] ?? null))) update.push({ id: row.id, round });
  }

  for (let i = 0; i < create.length; i += 500) await svc.ImportedRound.bulkCreate(create.slice(i, i + 500));
  await inBatches(update, (u) => svc.ImportedRound.update(u.id, u.round));
  await inBatches(remove, (r) => svc.ImportedRound.delete(r.id));
  await svc.UsgaLink.update(link.id, { status: 'approved', last_sync_at: new Date().toISOString() });
  return 'approved';
}
