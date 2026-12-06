#!/usr/bin/env node
// Builds a year-in-review story page from the Claude Code history on this computer.
// Reads ~/.claude/projects/**/*.jsonl. Writes one HTML file and one JSON file. Nothing is uploaded.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { spawn, execSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf('--' + name); return i === -1 ? def : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const log = (...a) => process.stderr.write(a.join(' ') + '\n');

const NOW = new Date();
const DAYS = arg('days', null) ? Number(arg('days')) : null;
const YEAR = Number(arg('year', NOW.getFullYear()));
const OUT_DIR = path.resolve(String(arg('out', path.join(os.homedir(), 'claude-code-wrapped'))));
const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const NAME = arg('name', null);
const STORY = arg('story', null);
const REUSE = argv.includes('--reuse');
const OPEN = !argv.includes('--no-open');

const pad = n => (n < 10 ? '0' + n : '' + n);
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const clamp = x => Math.max(0, Math.min(1, x));
const top = (o, n = 10) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, n);

const GENRES = { code: 'Building software', web: 'Web pages and design', research: 'Research', words: 'Writing', data: 'Data and spreadsheets', auto: 'Automation', media: 'Video and media', fix: 'Fixing things', chat: 'Thinking out loud' };
const ERAS = { code: 'building', web: 'design', research: 'research', words: 'writing', data: 'spreadsheet', auto: 'automation', media: 'video', fix: 'fix-it', chat: 'big questions' };
const BOOKS = { code: 'The Midnight Compiler', web: 'Two Pixels to the Left', research: 'Forty Tabs Open', words: 'Final Draft, Version Nine', data: 'What the Spreadsheet Knew', auto: 'While You Were Asleep', media: 'The Render Queue', fix: 'It Worked Yesterday', chat: 'Thinking Out Loud' };

const start = DAYS ? new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - DAYS + 1).getTime() : new Date(YEAR, 0, 1).getTime();
const end = DAYS ? NOW.getTime() + 60000 : Math.min(new Date(YEAR + 1, 0, 1).getTime(), NOW.getTime() + 60000);
const tag = DAYS ? `last-${DAYS}-days` : String(YEAR);
fs.mkdirSync(OUT_DIR, { recursive: true });
const jsonPath = path.join(OUT_DIR, `wrapped-${tag}.json`);
const htmlPath = path.join(OUT_DIR, `wrapped-${tag}.html`);

let data;
if (argv.includes('--demo')) {
  data = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'demo.json'), 'utf8')); // made-up person, for screenshots
} else if (REUSE && fs.existsSync(jsonPath)) {
  data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  log('Using the numbers from the last scan.');
} else {
  data = await scan();
}
if (STORY) {
  try { data.story = { ...(data.story || {}), ...JSON.parse(fs.readFileSync(String(STORY), 'utf8')) }; }
  catch (e) { log('Could not read the story file, using the built-in lines:', e.message); }
}
fs.writeFileSync(jsonPath, JSON.stringify(data, null, 1));
build(data);

// ---------------------------------------------------------------- scan
async function scan() {
  const projectsDir = path.join(CLAUDE_DIR, 'projects');
  if (!fs.existsSync(projectsDir)) { log(`No Claude Code history found at ${projectsDir}.`); process.exit(2); }
  const groups = [];
  for (const d of fs.readdirSync(projectsDir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const files = []; let size = 0;
    const walk = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'tool-results') walk(p); }
      else if (e.name.endsWith('.jsonl')) { const st = fs.statSync(p); if (st.mtimeMs >= start) { files.push(p); size += st.size; } }
    } };
    try { walk(path.join(projectsDir, d.name)); } catch {}
    if (files.length) groups.push({ files, size });
  }
  const totalFiles = groups.reduce((a, g) => a + g.files.length, 0);
  const totalBytes = groups.reduce((a, g) => a + g.size, 0);
  if (!totalFiles) { log('No sessions found for this period.'); process.exit(2); }
  log(`Reading ${totalFiles.toLocaleString()} session files (${(totalBytes / 1e9).toFixed(1)} GB). This stays on your computer.`);

  // Files from one project stay in one worker, so a resumed session is never counted twice.
  const nWorkers = Math.max(1, Math.min(8, (os.cpus()?.length || 2) - 1));
  const buckets = Array.from({ length: nWorkers }, () => ({ files: [], size: 0 }));
  const place = (files, size) => { const b = buckets.reduce((m, x) => (x.size < m.size ? x : m)); b.files.push(...files); b.size += size; };
  for (const g of groups.sort((a, b) => b.size - a.size)) {
    if (g.size > totalBytes / nWorkers && nWorkers > 1) { // one huge project: split it by session folder
      const bySession = {};
      for (const f of g.files) { const rel = path.relative(projectsDir, f).split(path.sep); (bySession[rel[1].replace(/\.jsonl$/, '')] ||= []).push(f); }
      for (const fs_ of Object.values(bySession)) place(fs_, fs_.reduce((a, f) => a + fs.statSync(f).size, 0));
    } else place(g.files, g.size);
  }
  let done = 0, lastPct = -1;
  const parts = await Promise.all(buckets.filter(b => b.files.length).map(b => new Promise((resolve, reject) => {
    const w = new Worker(path.join(HERE, 'worker.mjs'), { workerData: { files: b.files, start, end } });
    w.on('message', m => {
      if (m.progress) { done++; const pct = Math.floor(done / totalFiles * 10) * 10; if (pct !== lastPct) { lastPct = pct; log(`  ${pct}%`); } }
      else if (m.done) resolve(m);
    });
    w.on('error', reject);
  })));

  const wall = new Uint8Array(parts[0].minuteMap.length);
  for (const p of parts) for (let i = 0; i < wall.length; i++) if (p.minuteMap[i]) wall[i] = 1;
  const A = parts.map(p => p.done).reduce(merge);
  return derive(A, wall);
}

function merge(a, b) {
  for (const k of Object.keys(b)) {
    const x = a[k], y = b[k];
    if (y == null) continue;
    if (x == null) { a[k] = y; continue; }
    if (k === 'firstPrompt') a[k] = y.ts < x.ts ? y : x;
    else if (k === 'longestPrompt') a[k] = y.words > x.words ? y : x;
    else if (k === 'latestNight') a[k] = y.mins > x.mins ? y : x;
    else if (k === 'first') a[k] = Math.min(x, y);
    else if (k === 'last') a[k] = Math.max(x, y);
    else if (Array.isArray(x)) a[k] = k === 'sessions' ? x.concat(y) : x.map((v, i) => v + y[i]);
    else if (typeof x === 'number') a[k] = x + y;
    else if (typeof x === 'object') merge(x, y);
  }
  return a;
}

// ---------------------------------------------------------------- stats
function prettyModel(id) {
  const s = String(id).replace(/^claude-/, '').replace(/-\d{8}$/, '').replace(/\[.*\]$/, '');
  const parts = s.split('-');
  const fam = parts.find(p => /^[a-z]+$/i.test(p));
  const nums = parts.filter(p => /^\d+$/.test(p));
  if (!fam) return id;
  return fam.charAt(0).toUpperCase() + fam.slice(1) + (nums.length ? ' ' + nums.join('.') : '');
}

function derive(A, wall) {
  const dayKeys = Object.keys(A.days).filter(k => A.days[k].prompts || A.days[k].msgs).sort();
  if (!dayKeys.length) { log('No activity found for this period.'); process.exit(2); }
  const n = A.n;
  const firstDay = dayKeys[0], lastDay = dayKeys[dayKeys.length - 1];
  const coverageDays = Math.round((new Date(lastDay) - new Date(firstDay)) / 864e5) + 1;
  let streak = 0, best = 0, bestEnd = null, prev = null;
  for (const k of dayKeys) {
    streak = prev && Math.round((new Date(k) - new Date(prev)) / 864e5) === 1 ? streak + 1 : 1;
    if (streak > best) { best = streak; bestEnd = k; }
    prev = k;
  }
  const wallMin = wall.reduce((a, b) => a + b, 0);
  const sessions = A.sessions.filter(s => !s.sub && s.prompts > 0);
  const claudeMin = A.sessions.reduce((a, s) => a + s.activeMin, 0);
  const lens = sessions.map(s => s.activeMin).sort((a, b) => a - b);
  const medianSession = lens.length ? lens[Math.floor(lens.length / 2)] : 0;
  const longest = sessions.reduce((b, s) => (!b || s.activeMin > b.activeMin ? s : b), null);

  // models
  const mTotal = Object.values(A.models).reduce((a, r) => a + r.msgs, 0) || 1;
  const byName = {};
  for (const [id, r] of Object.entries(A.models)) {
    const name = prettyModel(id);
    const row = (byName[name] ||= { name, msgs: 0, out: 0, tokens: 0, first: null });
    row.msgs += r.msgs; row.out += r.out; row.tokens += r.in + r.out + r.cacheRead + r.cacheWrite;
    row.first = row.first ? Math.min(row.first, r.first) : r.first;
  }
  const models = Object.values(byName).sort((a, b) => b.msgs - a.msgs).map(m => ({ ...m, share: m.msgs / mTotal, first: dayKey(new Date(m.first)) }));
  const tokensOut = models.reduce((a, m) => a + m.out, 0);
  const tokensAll = models.reduce((a, m) => a + m.tokens, 0);

  // things used: skills, connectors
  const uses = o => Object.entries(o || {}).map(([name, it]) => {
    const peak = top(it.days, 1)[0] || [null, 0];
    return { name, count: it.count, first: dayKey(new Date(it.first)), days: Object.keys(it.days).length, peakDay: peak[0], peakCount: peak[1], topProject: (top(it.projects, 1)[0] || [''])[0] };
  }).sort((a, b) => b.count - a.count);
  const skills = uses(A.skills), mcp = uses(A.mcp);
  const skillTotal = skills.reduce((a, s) => a + s.count, 0) || 1;
  skills.forEach(s => { s.share = s.count / skillTotal; });
  const toolTotal = Object.values(A.tools).reduce((a, b) => a + b, 0) || 1;
  const tools = top(A.tools, 8).map(([name, count]) => ({ name, count, share: count / toolTotal }));

  // projects
  const projects = Object.entries(A.projects).filter(([k, p]) => k !== 'unknown' && p.sessions > 0).map(([name, p]) => {
    const peak = top(p.days, 1)[0] || [null, 0];
    return { name, minutes: p.minutes, prompts: p.prompts, sessions: p.sessions, first: dayKey(new Date(p.first)), last: dayKey(new Date(p.last)), days: Object.keys(p.days).length, peakDay: peak[0], peakMinutes: peak[1] };
  }).sort((a, b) => b.minutes - a.minutes);

  // genres
  const gMap = {};
  for (const s of sessions) gMap[s.genre] = (gMap[s.genre] || 0) + Math.max(1, s.prompts);
  const gTotal = Object.values(gMap).reduce((a, b) => a + b, 0) || 1;
  const genres = top(gMap, 9).map(([key, c]) => ({ key, label: GENRES[key], share: c / gTotal }));
  const langTotal = Object.values(A.langs).reduce((a, b) => a + b, 0) || 1;
  const langs = top(A.langs, 6).map(([name, count]) => ({ name, count, share: count / langTotal }));

  // clock
  const hTotal = A.hours.reduce((a, b) => a + b, 0) || 1;
  const peakHour = A.hours.indexOf(Math.max(...A.hours));
  const span = (from, to) => { let c = 0; for (let h = from; h !== to; h = (h + 1) % 24) c += A.hours[h]; return c / hTotal; };
  const nightShare = span(22, 5);
  const clockLabel = peakHour >= 22 || peakHour < 5 ? 'after midnight' : peakHour < 9 ? 'before breakfast' : peakHour < 12 ? 'before lunch' : peakHour < 17 ? 'in the afternoon' : 'after dinner';
  const biggestKey = dayKeys.reduce((b, k) => (A.days[k].prompts > A.days[b].prompts ? k : b), dayKeys[0]);

  // month by month
  const months = Object.keys(A.months).sort().filter(k => A.months[k].prompts || A.months[k].msgs).map(k => {
    const m = A.months[k];
    const g = (top(m.genres, 1)[0] || ['chat'])[0];
    return { key: k, label: MONTHS[Number(k.slice(5)) - 1], prompts: m.prompts, replies: m.msgs,
      activeDays: dayKeys.filter(d => d.startsWith(k)).length,
      topProject: (top(m.projects, 1)[0] || [''])[0], topSkill: (top(m.skills, 1)[0] || [''])[0],
      topModel: prettyModel((top(A.monthModels[k], 1)[0] || [''])[0]), genre: g, era: ERAS[g] };
  });

  // relationship status
  const P = Math.max(1, n.prompts);
  const activeRatio = dayKeys.length / Math.max(1, coverageDays);
  const pushback = (n.interrupts + n.wrong) / P;
  const bigModels = models.filter(m => m.share >= 0.1).length;
  const helpers = n.subagents / P;
  const scores = {
    married: activeRatio >= 0.6 ? activeRatio * 0.6 + (models[0]?.share || 0) * 0.4 : 0,
    complicated: clamp(pushback / 0.12) * 0.95,
    open: clamp((bigModels - 1) / 2) * 0.55 + clamp(helpers / 0.25) * 0.4,
    distance: activeRatio < 0.35 ? 1 - activeRatio : 0,
    situationship: clamp(nightShare / 0.35) * 0.6 + (medianSession < 10 ? 0.35 : 0),
    honeymoon: coverageDays <= 21 && !DAYS ? 0.85 : 0, // a history this short means they have only just started
  };
  const pct = x => Math.round(x * 100) + '%';
  const STATUS = {
    married: { name: 'Married', line: 'You show up almost every day and you rarely look at another model.', why: [`Active on ${dayKeys.length} of ${coverageDays} days`, `${pct(models[0]?.share || 0)} of replies from ${models[0]?.name}`] },
    complicated: { name: "It's complicated", line: 'You love the work. You also stop it halfway and say so.', why: [`${n.interrupts.toLocaleString()} answers stopped midway`, `${n.wrong.toLocaleString()} times you said it was wrong`] },
    open: { name: 'Open relationship', line: 'One Claude was never going to be enough for you.', why: [`${bigModels} models in regular use`, `${n.subagents.toLocaleString()} helper agents sent out`] },
    distance: { name: 'Long distance', line: 'Days of silence, then you turn up with a huge request.', why: [`Active on ${dayKeys.length} of ${coverageDays} days`, `Longest run of days: ${best}`] },
    situationship: { name: 'Situationship', line: 'Short visits, mostly late, never any small talk.', why: [`${pct(nightShare)} of prompts sent between 10pm and 5am`, `A typical session lasts ${medianSession} minutes`] },
    honeymoon: { name: 'Honeymoon phase', line: 'It is all new and you cannot stop.', why: [`Your history starts on ${firstDay}`, `${n.prompts.toLocaleString()} prompts already`] },
  };
  const statusKey = top(scores, 1)[0][0];
  const status = { key: statusKey, ...STATUS[statusKey], scores, all: Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v.name])) };

  // Claude age: a joke number made from manners, bedtime and patience
  const typed = Math.max(1, n.prompts);
  const polite = (n.please + n.thanks) / typed;
  const avgWords = n.words / typed;
  const shouting = (n.caps + n.swears) / typed;
  const planning = n.plans / Math.max(1, sessions.length);
  const parts = [
    ['You say please and thank you', 22 * clamp(polite / 0.25)],
    ['You write long, careful prompts', 10 * clamp(avgWords / 120)],
    ['You make a plan before you build', 8 * clamp(planning / 0.3)],
    ['You are still typing after midnight', -14 * clamp(nightShare / 0.3)],
    ['You type in capitals when it goes wrong', -8 * clamp(shouting / 0.05)],
    ['You cut answers off halfway', -8 * clamp(pushback / 0.12)],
  ];
  const age = Math.round(Math.max(16, Math.min(79, 34 + parts.reduce((a, p) => a + p[1], 0))));
  const reasons = parts.filter(p => Math.abs(p[1]) >= 2).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3).map(p => p[0]);

  const topGenre = genres[0]?.key || 'chat';
  let who = NAME;
  if (!who) { try { who = execSync('git config --global user.name', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split(/\s+/)[0]; } catch {} }
  if (!who) who = os.userInfo().username.split(/[ ._-]/)[0];
  const hours = Math.round(wallMin / 60);
  return {
    meta: { year: YEAR, tag, days: DAYS, name: who.charAt(0).toUpperCase() + who.slice(1), from: firstDay, to: lastDay, coverageDays,
      partial: !DAYS && (new Date(firstDay) - new Date(YEAR, 0, 1)) / 864e5 > 14, generatedAt: NOW.toISOString(), files: A.files },
    totals: { prompts: n.prompts, words: n.words, hours, claudeHours: Math.round(claudeMin / 60), activeDays: dayKeys.length, streak: best, streakEnd: bestEnd,
      sessions: sessions.length, replies: n.msgs, toolCalls: n.toolCalls, tokensOut, tokensAll, lines: n.lines, files: A.editedFiles, subagents: n.subagents,
      thinkHours: Math.round(n.thinkMs / 36e5), medianSession, longestSessionMin: longest?.activeMin || 0, longestSessionTitle: longest?.title || null, avgWords: Math.round(avgWords) },
    firstPrompt: A.firstPrompt ? { text: A.firstPrompt.text, date: dayKey(new Date(A.firstPrompt.ts)), project: A.firstPrompt.project } : null,
    calendar: Object.fromEntries(dayKeys.map(k => [k, A.days[k].prompts + A.days[k].msgs])),
    models, skills: skills.slice(0, 12), skillCount: skills.length, mcp: mcp.slice(0, 8), tools, projects: projects.slice(0, 8), projectCount: projects.length,
    genres, langs,
    clock: { hours: A.hours, weekdays: A.weekdays, peakHour, label: clockLabel, nightShare, latestNight: A.latestNight ? { time: `${Math.floor(A.latestNight.mins / 60)}:${pad(A.latestNight.mins % 60)}`, date: dayKey(new Date(A.latestNight.ts)) } : null },
    biggestDay: { date: biggestKey, prompts: A.days[biggestKey].prompts, tools: A.days[biggestKey].tools, replies: A.days[biggestKey].msgs },
    months,
    little: { please: n.please, thanks: n.thanks, sorry: n.sorry, swears: n.swears, caps: n.caps, questions: n.questions, interrupts: n.interrupts, wrong: n.wrong,
      right: n.right, commits: n.commits, compactions: n.compactions, plans: n.plans, images: n.images, searches: n.searches, errors: n.errors, night: n.night,
      longestPromptWords: A.longestPrompt?.words || 0, slash: n.slash },
    status, age: { value: age, reasons },
    story: { bookTitle: BOOKS[topGenre], bookBlurb: `${n.prompts.toLocaleString()} prompts, ${hours.toLocaleString()} hours and one person who would not leave it alone.`, eras: {} },
  };
}

// ---------------------------------------------------------------- page
function build(d) {
  const tplPath = path.join(ROOT, 'assets', 'template.html');
  if (!fs.existsSync(tplPath)) { log('Numbers saved to ' + jsonPath); return; }
  let html = fs.readFileSync(tplPath, 'utf8');
  const fontDir = path.join(ROOT, 'assets', 'fonts');
  const fonts = fs.existsSync(fontDir) ? fs.readdirSync(fontDir).filter(f => f.endsWith('.woff2')).map(f => {
    const [family, weight, style] = f.replace('.woff2', '').split('-');
    return `@font-face{font-family:"${family}";font-weight:${weight};font-style:${style || 'normal'};font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(fontDir, f)).toString('base64')}) format("woff2")}`;
  }).join('\n') : '';
  html = html.replace('/*__FONTS__*/', () => fonts).replace('"__DATA__"', () => JSON.stringify(d).replace(/</g, '\\u003c'));
  fs.writeFileSync(htmlPath, html);
  const t = d.totals;
  log(`Done. ${t.prompts.toLocaleString()} prompts, ${t.hours.toLocaleString()} hours, ${t.activeDays} active days.`);
  process.stdout.write(htmlPath + '\n');
  if (OPEN) {
    const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', htmlPath]] : process.platform === 'darwin' ? ['open', [htmlPath]] : ['xdg-open', [htmlPath]];
    try { spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' }).unref(); } catch {}
  }
}
