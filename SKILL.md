---
name: wrapped
description: Use when someone says "wrapped", "/wrapped", "my Claude Code wrapped", "my year in Claude Code", "my month in Claude Code", or asks for a year-in-review of how they used Claude Code. Reads the Claude Code history on this computer and builds a story page with sound, trading cards, a relationship status, a Claude age, a book title, a receipt and a share card. Nothing is uploaded.
argument-hint: [--year 2026] [--days 30] [--name Alex]
---

# Wrapped for Claude Code

One command turns the Claude Code history on this computer into a story the person taps through, then pictures they can save and post. It needs Node 18 or newer. It needs no API key and installs nothing.

## Run it

1. Check Node:

   ```bash
   node --version
   ```

   If Node is missing or older than 18, tell them to install the LTS version from nodejs.org, then stop.

2. Scan the history. This takes from a few seconds to about two minutes. Pass `--name` with their first name if you know it.

   ```bash
   node "<this skill folder>/scripts/wrapped.mjs" --no-open
   ```

   - `--year 2025` builds an earlier year.
   - `--days 30` builds the last 30 days instead of the year. Use it when they ask for their month, or when the scan says their history is short.
   - `--out <folder>` changes where the files go. The default is `~/claude-code-wrapped/`.
   - If it exits saying there is no history, they have not used Claude Code on this computer in that period. Say so and stop.

3. Read the JSON it wrote (`wrapped-<year>.json`, or `wrapped-last-30-days.json`) and write the personal lines. Save them as `story.json` in the same folder:

   ```json
   {
     "bookTitle": "a book title for their year, six words at most",
     "bookBlurb": "one sentence for the back cover, 25 words at most",
     "eras": { "2026-10": "four words at most that name that month", "2026-11": "..." },
     "closing": "one sentence to end on, 20 words at most"
   }
   ```

   Rules for these lines:
   - Base every line on numbers and names that are in the JSON. Invent nothing.
   - The book title and blurb are printed on the share card, so keep project names, file names and prompt text out of them.
   - Write an era for every month in `months`. Use that month's `genre`, `topSkill`, `topModel`, `prompts` and `activeDays`.
   - Plain words, warm and a little teasing. Never mean.

4. Build the page with those lines and open it:

   ```bash
   node "<this skill folder>/scripts/wrapped.mjs" --reuse --story "<folder>/story.json"
   ```

   Add the same `--year` or `--days` you used in step 2, so it picks up the same scan.

5. Tell them three things and no more: their hours, that a relationship status and a Claude age are waiting inside, and to turn the sound on. Give the page path. Do not give away the status or the age.

6. If `meta.partial` is true, add one line: Claude Code clears sessions older than 30 days unless told otherwise, so their story starts on `meta.from`. Adding `"cleanupPeriodDays": 400` to `~/.claude/settings.json` keeps a full year for next time. Change that setting only if they ask you to.

## What is in the story

Cover, first prompt, a guess-the-hours question, hours, days active, prompts and words, top model, five trading cards (model, skill, connector, tool, habit), what they used it for, their biggest project, their clock, their biggest day, month by month, the small things, what Claude did, relationship status (one of six), Claude age (they guess first), their year as a book, a receipt, a share card in four colours, and a closing slide.

Slides with no data are left out.

Controls: tap the right side to go on, the left side to go back, hold to pause. On a keyboard: arrow keys, space, `p` to pause, `m` to mute. Add `?mute=1` to the address to start silent and `?still=1` to switch off motion.

## Privacy

- The scan reads `~/.claude/projects/**/*.jsonl`, or the folder in `CLAUDE_CONFIG_DIR` if that is set. It opens no network connection.
- The page shows their first prompt and their project names. The pictures they can save (cards, receipt, share card) leave both out.
- The lines you write in step 3 come from counts in the JSON. Do not open their session files to write them.

## How the numbers are worked out

- Hours: minutes in which a session was active, with any pause over five minutes left out. Sessions running side by side count once. "Claude time" adds them up.
- Prompts: messages a person typed. Tool results, scheduled runs and messages from other sessions are left out.
- Relationship status: the highest of six scores built from active days, share of the top model, answers stopped halfway, number of models in regular use, helper agents, late-night share and session length.
- Claude age: a joke number. It starts at 34. Politeness, long prompts and planning add years. Late nights, capitals and stopping answers take years away.
- Words written back: output tokens times 0.75, which is a rough rule.

## Files

- `scripts/wrapped.mjs`: finds the session files, runs the scan on worker threads, works out the stats, writes the JSON and the page.
- `scripts/worker.mjs`: reads the session files.
- `assets/template.html`: the story player, the sound and the pictures. The data and fonts are built into the output, so it is one file.
- `assets/demo.json`: a made-up person, used with `--demo` for screenshots.
