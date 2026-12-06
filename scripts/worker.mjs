// Reads Claude Code session files and returns counts. Runs as a worker thread.
// Nothing here writes to disk or opens a network connection.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { parentPort, workerData } from 'node:worker_threads';

const { files, start, end } = workerData;
const MIN = 60000;
const GAP = 5 * MIN; // a pause longer than this is not counted as time with Claude
const minuteMap = new Uint8Array(Math.ceil((end - start) / MIN) + 2);

const CODE = { js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', py: 'Python', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', swift: 'Swift', rb: 'Ruby', php: 'PHP', c: 'C', h: 'C', cpp: 'C++', cs: 'C#', sh: 'Shell', ps1: 'PowerShell', sql: 'SQL', vue: 'Vue', svelte: 'Svelte', dart: 'Dart', lua: 'Lua', r: 'R' };
const WEB = { html: 'HTML', htm: 'HTML', css: 'CSS', scss: 'CSS', svg: 'SVG' };
const WORDS = { md: 'Markdown', mdx: 'Markdown', txt: 'Text', docx: 'Word' };
const DATA = { csv: 'CSV', tsv: 'CSV', xlsx: 'Excel', json: 'JSON', jsonl: 'JSON', yaml: 'YAML', yml: 'YAML', ipynb: 'Notebook', toml: 'TOML' };
const MEDIA = /\.(mp4|mov|mp3|wav|webm|gif|png|jpe?g|srt)\b/i;
const RESEARCH_TOOL = /^(WebSearch|WebFetch)$|firecrawl|apify|tavily|exa|browser|chrome|playwright|semrush/i;
const FIX_WORDS = /\b(fix|error|bug|broken|crash|fail(?:s|ed|ing)?|not working|doesn'?t work|wrong)\b/i;
const SWEAR = /\b(damn|shit|fuck\w*|wtf|crap|bloody hell)\b/gi;

const A = {
  days: {}, hours: new Array(24).fill(0), weekdays: new Array(7).fill(0),
  models: {}, monthModels: {}, tools: {}, mcp: {}, skills: {}, agents: {}, langs: {},
  projects: {}, sessions: [], months: {}, entry: {},
  n: { prompts: 0, words: 0, chars: 0, msgs: 0, toolCalls: 0, please: 0, thanks: 0, sorry: 0, swears: 0, caps: 0, questions: 0,
    interrupts: 0, right: 0, commits: 0, compactions: 0, plans: 0, images: 0, searches: 0, errors: 0, lines: 0, subagents: 0,
    night: 0, thinkMs: 0, slash: 0, wrong: 0 },
  files: 0, firstPrompt: null, longestPrompt: null, latestNight: null,
};
const BUILTIN = new Set('model clear compact config help resume login logout cost status exit quit fast mcp memory permissions hooks agents plugin plugins init review doctor usage context rewind add-dir bug terminal-setup vim ide effort output-style statusline tasks export rename upgrade privacy-settings release-notes todos bashes stats theme color skills'.split(' '));
const seenMsg = new Set();
const seenPrompt = new Set();
const editedFiles = new Set();

const pad = n => (n < 10 ? '0' + n : '' + n);
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = k => (A.days[k] ||= { prompts: 0, msgs: 0, tools: 0, out: 0 });
const month = k => (A.months[k] ||= { prompts: 0, msgs: 0, out: 0, skills: {}, projects: {}, genres: {}, tools: {} });
const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
const item = (o, k) => (o[k] ||= { count: 0, first: null, days: {}, projects: {} });

function projectName(cwd) {
  if (!cwd) return 'unknown';
  const p = cwd.replace(/\\/g, '/').replace(/\/+$/, '');
  const wt = p.match(/\.claude-worktrees\/([^/]+)/) || p.match(/\/worktrees\/([^/]+)/);
  if (wt) return wt[1].replace(/-[0-9a-f]{6}$/, '');
  if (/scratch-workspaces|\/scratch-\d{4}/.test(p)) return 'scratch';
  if (/\/\.claude$/.test(p)) return '.claude';
  return p.split('/').pop() || p;
}

function humanText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  let t = '';
  for (const c of content) {
    if (c.type === 'tool_result') return null; // a tool answer, not a person
    if (c.type === 'text') t += c.text + '\n';
  }
  return t;
}
const NOT_HUMAN = /^\s*(<|\[Request interrupted|This session is being continued|Background \(from the session|Caveat:|\[Artifact comment|Base directory for this skill)/;
const strip = t => t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').replace(/<pasted_content[\s\S]*?<\/pasted_content[^>]*>/g, '').trim();

function touchUse(kind, name, ts, dk, mk, project) {
  const it = item(A[kind], name);
  it.count++;
  if (!it.first || ts < it.first) it.first = ts;
  bump(it.days, dk);
  bump(it.projects, project);
  if (kind === 'skills') bump(month(mk).skills, name);
}

async function processFile(file) {
  const isSub = /[\\/]subagents[\\/]/.test(file);
  const S = { id: path.basename(file, '.jsonl'), project: null, start: 0, end: 0, prompts: 0, activeMin: 0, title: null, sub: isSub,
    g: { code: 0, web: 0, research: 0, words: 0, data: 0, auto: 0, media: 0, fix: 0 }, out: 0 };
  const stamps = [];
  const rl = readline.createInterface({ input: fs.createReadStream(file, { highWaterMark: 1 << 20 }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (line.length < 20) continue;
    const head = line.length > 400 ? line.slice(0, 400) : line;
    const isUser = line.includes('"type":"user"');
    const isAsst = !isUser && line.includes('"type":"assistant"');
    if (!isUser && !isAsst) {
      if (head.includes('"custom-title"')) { try { S.title = JSON.parse(line).customTitle || S.title; } catch {} }
      else if (head.includes('"compact_boundary"')) { const m = line.match(/"timestamp":"([^"]+)"/); const t = m ? Date.parse(m[1]) : 0; if (t >= start && t < end && !isSub) A.n.compactions++; }
      continue;
    }
    let o;
    if (line.length > 400000 && isUser) { // huge tool output: keep the time, skip the parse
      const m = line.match(/"timestamp":"([^"]+)"/); const t = m ? Date.parse(m[1]) : 0;
      if (t >= start && t < end) stamps.push(t);
      continue;
    }
    try { o = JSON.parse(line); } catch { continue; }
    const ts = Date.parse(o.timestamp);
    if (!(ts >= start && ts < end)) continue;
    stamps.push(ts);
    const d = new Date(ts); const dk = dayKey(d); const mk = dk.slice(0, 7);
    if (!S.project && o.cwd) S.project = projectName(o.cwd);
    const project = S.project || 'unknown';
    if (!S.start || ts < S.start) S.start = ts;
    if (ts > S.end) S.end = ts;

    if (o.type === 'user') {
      const c = o.message?.content;
      if (Array.isArray(c)) for (const b of c) {
        if (b.type === 'tool_result' && b.is_error) A.n.errors++;
        if (b.type === 'image' && !isSub) A.n.images++;
      }
      if (isSub || o.isSidechain || o.isMeta || o.promptSource === 'system' || (o.origin?.kind && o.origin.kind !== 'human')) continue;
      const raw = humanText(c);
      if (raw == null) continue;
      if (/\[Request interrupted by user/.test(raw)) { A.n.interrupts++; continue; }
      const cmd = raw.match(/<command-name>\/?([^<\s]+)<\/command-name>/);
      if (cmd) { A.n.slash++; const c = cmd[1].replace(/^\//, '').split(':').pop(); if (!BUILTIN.has(c)) touchUse('skills', c, ts, dk, mk, project); }
      const text = cmd ? '' : strip(raw);
      if (!cmd && (NOT_HUMAN.test(text) || (!text && o.origin?.kind !== 'human'))) continue;
      const key = (o.promptId || '') + '|' + text.slice(0, 80) + '|' + Math.floor(ts / 1000);
      if (seenPrompt.has(key)) continue;
      seenPrompt.add(key);
      A.n.prompts++; S.prompts++;
      day(dk).prompts++; month(mk).prompts++; bump(month(mk).projects, project);
      A.hours[d.getHours()]++; A.weekdays[d.getDay()]++;
      bump(A.entry, o.entrypoint || 'unknown');
      if (!text) continue;
      const words = text.split(/\s+/).filter(Boolean).length;
      A.n.words += words; A.n.chars += text.length;
      if (/\bplease\b|\bpls\b/i.test(text)) A.n.please++;
      if (/\bthank(s| you)\b|\bthx\b/i.test(text)) A.n.thanks++;
      if (/\bsorry\b/i.test(text)) A.n.sorry++;
      if (/\b(that'?s|this is|you'?re|it'?s) (wrong|not right|incorrect)\b|\bno,? (that|this)\b/i.test(text)) A.n.wrong++;
      A.n.swears += (text.match(SWEAR) || []).length;
      if (text.includes('?')) A.n.questions++;
      const letters = text.replace(/[^A-Za-z]/g, '');
      if (letters.length >= 8 && letters === letters.toUpperCase()) A.n.caps++;
      if (FIX_WORDS.test(text)) S.g.fix++;
      const h = d.getHours();
      if (h < 5) { A.n.night++; const mins = h * 60 + d.getMinutes(); if (!A.latestNight || mins > A.latestNight.mins) A.latestNight = { mins, ts }; }
      if (!A.firstPrompt || ts < A.firstPrompt.ts) A.firstPrompt = { ts, text: text.slice(0, 400), project };
      if (!A.longestPrompt || words > A.longestPrompt.words) A.longestPrompt = { words, ts };
      continue;
    }

    // assistant
    const m = o.message; if (!m) continue;
    const content = Array.isArray(m.content) ? m.content : [];
    if (o.thinkingDurationMs) A.n.thinkMs += o.thinkingDurationMs;
    for (const b of content) {
      if (b.type === 'text') { if (!isSub && /You(’|')re absolutely right/i.test(b.text)) A.n.right++; continue; }
      if (b.type !== 'tool_use') continue;
      const name = b.name || 'unknown'; const inp = b.input || {};
      A.n.toolCalls++; day(dk).tools++;
      if (name.startsWith('mcp__')) {
        const server = name.split('__')[1] || 'mcp';
        if (!/^ccd_|^[0-9a-f]{8}-[0-9a-f]{4}/.test(server)) touchUse('mcp', server.replace(/^plugin_[^_]+_/, '').replace(/[_-]+/g, ' ').toLowerCase(), ts, dk, mk, project);
        bump(A.tools, 'MCP tools'); bump(month(mk).tools, 'MCP tools');
        if (RESEARCH_TOOL.test(name)) S.g.research++; else if (!/^mcp__ccd_/.test(name)) S.g.auto++;
        continue;
      }
      bump(A.tools, name); bump(month(mk).tools, name);
      if (name === 'Skill' && inp.skill) touchUse('skills', String(inp.skill).split(':').pop(), ts, dk, mk, project);
      else if (name === 'Agent' || name === 'Task') { A.n.subagents++; bump(A.agents, inp.subagent_type || 'general-purpose'); }
      else if (name === 'ExitPlanMode') A.n.plans++;
      else if (name === 'WebSearch') { A.n.searches++; S.g.research++; }
      else if (name === 'WebFetch') S.g.research++;
      else if (name === 'Bash' || name === 'PowerShell') {
        const c = String(inp.command || '');
        if (/\bgit commit\b/.test(c)) A.n.commits++;
        if (/\b(ffmpeg|ffprobe|whisper|yt-dlp)\b/.test(c) || MEDIA.test(c)) S.g.media++;
      } else if (name === 'Edit' || name === 'Write' || name === 'MultiEdit' || name === 'NotebookEdit') {
        const fp = String(inp.file_path || inp.notebook_path || '');
        const ext = (fp.split('.').pop() || '').toLowerCase();
        editedFiles.add(fp);
        const text = name === 'Write' ? inp.content : inp.new_string;
        if (typeof text === 'string') A.n.lines += text.split('\n').length;
        const lang = CODE[ext] || WEB[ext] || WORDS[ext] || DATA[ext];
        if (lang) bump(A.langs, lang);
        if (CODE[ext]) S.g.code++; else if (WEB[ext]) S.g.web++; else if (WORDS[ext]) S.g.words++; else if (DATA[ext]) S.g.data++;
      }
    }
    const id = m.id;
    if (id && seenMsg.has(id)) continue; // one reply is stored as several lines
    if (id) seenMsg.add(id);
    A.n.msgs++; day(dk).msgs++; month(mk).msgs++;
    const u = m.usage || {}; const model = m.model || 'unknown';
    if (model !== '<synthetic>') {
      const row = (A.models[model] ||= { msgs: 0, in: 0, out: 0, cacheRead: 0, cacheWrite: 0, first: null });
      row.msgs++; row.in += u.input_tokens || 0; row.out += u.output_tokens || 0;
      row.cacheRead += u.cache_read_input_tokens || 0; row.cacheWrite += u.cache_creation_input_tokens || 0;
      if (!row.first || ts < row.first) row.first = ts;
      bump((A.monthModels[mk] ||= {}), model);
    }
    day(dk).out += u.output_tokens || 0; month(mk).out += u.output_tokens || 0; S.out += u.output_tokens || 0;
  }

  if (!stamps.length) return;
  A.files++;
  stamps.sort((a, b) => a - b);
  let active = 1;
  const mark = (a, b) => { for (let i = Math.floor((a - start) / MIN), e = Math.floor((b - start) / MIN); i <= e; i++) minuteMap[i] = 1; };
  mark(stamps[0], stamps[0]);
  for (let i = 1; i < stamps.length; i++) {
    const gap = stamps[i] - stamps[i - 1];
    if (gap <= GAP) { active += gap / MIN; mark(stamps[i - 1], stamps[i]); } else { active += 1; mark(stamps[i], stamps[i]); }
  }
  S.activeMin = Math.round(active);
  const g = S.g; const order = [['code', g.code], ['web', g.web], ['research', g.research], ['words', g.words], ['data', g.data], ['auto', g.auto], ['media', g.media]];
  const best = order.reduce((b, x) => (x[1] > b[1] ? x : b), ['chat', 0]);
  S.genre = best[1] === 0 ? (g.fix ? 'fix' : 'chat') : (g.fix > best[1] ? 'fix' : best[0]);
  delete S.g;
  const mk = dayKey(new Date(S.start)).slice(0, 7);
  if (!isSub) bump(month(mk).genres, S.genre, Math.max(1, S.prompts));
  const P = (A.projects[S.project || 'unknown'] ||= { sessions: 0, prompts: 0, minutes: 0, first: null, last: null, days: {} });
  if (!isSub && S.prompts > 0) { P.sessions++; P.prompts += S.prompts; }
  P.minutes += S.activeMin;
  if (!P.first || S.start < P.first) P.first = S.start;
  if (!P.last || S.end > P.last) P.last = S.end;
  bump(P.days, dayKey(new Date(S.start)), S.activeMin);
  A.sessions.push(S);
}

for (const f of files) {
  try { await processFile(f); } catch (e) { /* unreadable file: skip it */ }
  parentPort.postMessage({ progress: 1 });
}
A.editedFiles = editedFiles.size;
parentPort.postMessage({ done: A, minuteMap }, [minuteMap.buffer]);
