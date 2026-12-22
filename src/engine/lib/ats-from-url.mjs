// Which ATS board a URL points at: { ats, slug, host }, with nulls when it is not a known board.
export function atsFromUrl(url) {
  let u;
  try { u = new URL(url); } catch { return { ats: null, host: null }; }
  const host = u.hostname.toLowerCase();
  // A stray % in a pasted URL ("100%-remote") is not a valid escape and makes
  // decodeURIComponent throw; keep such a segment as written.
  const decode = (segment) => { try { return decodeURIComponent(segment); } catch { return segment; } };
  const seg = u.pathname.split('/').filter(Boolean).map(decode);
  if (/(^|\.)greenhouse\.io$/.test(host)) {
    if (seg[0] === 'v1' && seg[1] === 'boards' && seg[2]) return { ats: 'greenhouse', slug: seg[2].toLowerCase(), host };
    if (seg[0] && !['embed', 'v1'].includes(seg[0])) return { ats: 'greenhouse', slug: seg[0].toLowerCase(), host };
    const forParam = u.searchParams.get('for');
    if (forParam) return { ats: 'greenhouse', slug: forParam.toLowerCase(), host };
  }
  if (/^api\.(?:eu\.)?lever\.co$/.test(host)) {
    if (seg[0] === 'v0' && seg[1] === 'postings' && seg[2]) return { ats: 'lever', slug: seg[2].toLowerCase(), host };
  } else if (/(^|\.)lever\.co$/.test(host) && seg[0]) {
    return { ats: 'lever', slug: seg[0].toLowerCase(), host };
  }
  if (host === 'jobs.ashbyhq.com' && seg[0]) return { ats: 'ashby', slug: seg[0].toLowerCase(), host };
  if (host === 'api.ashbyhq.com' && seg[0] === 'posting-api' && seg[1] === 'job-board' && seg[2]) {
    return { ats: 'ashby', slug: seg[2].toLowerCase(), host };
  }
  if (host === 'apply.workable.com' && seg[0]) {
    if (seg[0].toLowerCase() === 'j' && seg[1] && seg[1].toLowerCase() !== 'j') return { ats: 'workable', slug: null, host };
    if (seg[0].toLowerCase() === 'api') {
      const accIdx = seg.findIndex(s => s.toLowerCase() === 'accounts');
      if (accIdx > 0 && seg[accIdx + 1]) return { ats: 'workable', slug: seg[accIdx + 1].toLowerCase(), host };
    } else {
      return { ats: 'workable', slug: seg[0].toLowerCase(), host };
    }
  }
  const wd = host.match(/^([^.]+)\.(wd\d+)\.myworkdayjobs\.com$/);
  if (wd) {
    // /wday/cxs/{tenant}/{site}/..., /{locale}/{site}/job/... or /{site}/job/...:
    const isCxs = seg[0]?.toLowerCase() === 'wday' && seg[1]?.toLowerCase() === 'cxs';
    const jobIdx = seg.indexOf('job');
    const site = isCxs
      ? (seg[3] || '')
      : ((jobIdx > 0 ? seg[jobIdx - 1] : (seg.length > 1 && /^[a-z]{2}-[a-z]{2}$/i.test(seg[0]) ? seg[1] : seg[0])) || '');
    if (site) return { ats: 'workday', slug: `${wd[1]}|${wd[2]}|${site}`.toLowerCase(), host };
  }
  // The same boards on Workday's other host form, tenant in the path:
  // /recruiting/{tenant}/{site}/..., optionally after a locale.
  const wds = host.match(/^(wd\d+)\.myworkdaysite\.com$/);
  if (wds) {
    const at = /^[a-z]{2}-[a-z]{2}$/i.test(seg[0] || '') ? 1 : 0;
    if (seg[at]?.toLowerCase() === 'recruiting' && seg[at + 1] && seg[at + 2]) {
      return { ats: 'workday', slug: `${seg[at + 1]}|${wds[1]}|${seg[at + 2]}`.toLowerCase(), host, workdayHost: 'site' };
    }
  }
  const ic = host.match(/^(?:careers-)?([^.]+)\.icims\.com$/);
  if (ic) return { ats: 'icims', slug: ic[1].toLowerCase(), host };
  // A custom careers domain that embeds Greenhouse: the board token is not in the URL.
  if (u.searchParams.has('gh_jid')) return { ats: 'greenhouse', slug: null, host };
  return { ats: null, host };
}
