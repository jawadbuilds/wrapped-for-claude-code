<p align="center">
  <img src="docs/banner.png" alt="Wrapped for Claude Code. Your year in Claude Code, as a story you tap through. Runs on your computer and uploads nothing.">
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> ·
  <a href="#run"><b>Run</b></a> ·
  <a href="#what-you-get"><b>What you get</b></a> ·
  <a href="#privacy"><b>Privacy</b></a> ·
  <a href="#how-the-numbers-are-worked-out"><b>How the numbers work</b></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/licence-MIT-141413?style=flat-square" alt="MIT licence">
  <img src="https://img.shields.io/badge/node-18%2B-788c5d?style=flat-square" alt="Node 18 or newer">
  <img src="https://img.shields.io/badge/packages%20to%20install-0-6a9bcc?style=flat-square" alt="No packages to install">
  <img src="https://img.shields.io/badge/uploads-nothing-d97757?style=flat-square" alt="Uploads nothing">
</p>

Type `/wrapped` in Claude Code. It reads the history already on your computer and plays it back as a story: your hours, your top model, five trading cards, your relationship status with Claude, your Claude age, your year as a book and a receipt you can post.

<p align="center">
  <img src="docs/demo.gif" width="300" alt="The story playing: cover, hours, days active, top model, trading cards, clock, month by month, relationship status, Claude age, book, receipt and share card">
</p>

<p align="center"><sub>Every picture on this page uses a made-up person called Alex. Yours will show your own numbers.</sub></p>

## Install

You need [Claude Code](https://claude.com/claude-code) and Node 18 or newer. Check with `node --version`.

Open Claude Code and paste this:

```
Install the skill from https://github.com/jawadbuilds/wrapped-for-claude-code into my ~/.claude/skills/wrapped folder
```

<details>
<summary>Or clone it yourself</summary>

Mac or Linux:

```bash
git clone https://github.com/jawadbuilds/wrapped-for-claude-code ~/.claude/skills/wrapped
```

Windows (PowerShell):

```powershell
git clone https://github.com/jawadbuilds/wrapped-for-claude-code "$env:USERPROFILE\.claude\skills\wrapped"
```

</details>

## Run

Start a new Claude Code chat and type:

```
/wrapped
```

Claude scans your history, writes your book title and your month names, builds the page and opens it in your browser. Turn the sound on and tap through.

For your last 30 days, ask for your month:

```
/wrapped my last 30 days
```

<details>
<summary>Run it without Claude, and all the options</summary>

You get the same page, with built-in lines in place of the ones Claude writes.

```bash
node ~/.claude/skills/wrapped/scripts/wrapped.mjs
```

| Option | What it does |
|---|---|
| `--days 30` | Builds your last 30 days, so you can run it every month |
| `--year 2025` | Builds an earlier year, if your history goes back that far |
| `--name Alex` | Sets the name on the page |
| `--out <folder>` | Changes where the files go. The default is `~/claude-code-wrapped/` |
| `--no-open` | Builds the page without opening the browser |
| `--demo` | Builds the page with the made-up sample person |

The page is one file, so you can open it again any time. Add `?mute=1` to its address to start silent and `?still=1` to switch off motion.

</details>

## What you get

<p align="center"><img src="docs/cards.png" alt="Five trading cards: top model, top skill, top connector, top tool and top habit"></p>

Each card has its own stats and a rarity from Uncommon to Legendary. Save the ones you like and post them one at a time.

<p align="center"><img src="docs/identity.png" alt="Three slides: relationship status Married, Claude age 41, and a book called The Midnight Compiler"></p>

- **Relationship status.** One of six: Married, It's complicated, Open relationship, Long distance, Situationship or Honeymoon phase. The slide shows the two numbers that decided it.
- **Claude age.** You guess first. Then you see the age worked out from your manners, your bedtime and your patience.
- **Your year as a book.** Claude writes the title and the back-cover line from your stats.

<p align="center"><img src="docs/receipt.png" alt="Three slides: month by month, the receipt and the share card"></p>

- **The receipt.** Prompts, tool calls, helper agents, lines written and the number of times you said please.
- **The share card.** One picture with your headline numbers, in four colours.
- **Month by month.** Every month gets a name, such as "The video month".

The story also covers your first prompt, your days active and longest run, what you used Claude for, your biggest project, your busiest hour and your biggest day. A small synth made in the browser plays along, and the lines in the background move with it.

## Only a month of history?

Claude Code clears sessions older than 30 days unless you tell it to keep them. Two things help:

1. Ask for your last 30 days and treat it as your month.
2. To keep a full year from now on, add this to `~/.claude/settings.json`:

```json
{ "cleanupPeriodDays": 400 }
```

## Privacy

- The scan reads the session files in `~/.claude/projects` and opens no network connection.
- The page shows your first prompt and your project names.
- The pictures you can save (cards, receipt and share card) leave out prompts and project names.
- When you run it through Claude Code, Claude reads the finished counts to write your book title. It does not open your session files for that.

## How the numbers are worked out

<details>
<summary>Hours, prompts, status, age and words</summary>

- **Hours** are minutes in which a session was active. Any pause longer than five minutes is left out, and sessions running side by side count once.
- **Prompts** are messages you typed. Tool results, scheduled runs and messages from other sessions are left out.
- **Relationship status** is the highest of six scores. They use your active days, your top model's share, answers you stopped halfway, how many models you use, helper agents, late-night prompts and session length.
- **Claude age** is a joke number. It starts at 34. Politeness, long prompts and planning add years. Late nights, capitals and stopping answers take years away.
- **Words written back** is output tokens times 0.75, a rough rule.

There is no cost estimate and no "top percent of users" figure, because neither can be worked out honestly from local files.

</details>

## Credits

- The idea of a Wrapped for Claude Code comes from [nateherkai/claude-wrapped](https://github.com/nateherkai/claude-wrapped). This project is written from scratch and shares no code with it.
- Fonts: Poppins and Lora, both under the SIL Open Font License.
- Licence: MIT for the code. The fonts keep their own licence, see [`assets/fonts/README.md`](assets/fonts/README.md).

Made by [@marketing_with_ai_](https://www.instagram.com/marketing_with_ai_/). More free kits at [github.com/jawadbuilds](https://github.com/jawadbuilds), including [Claude for Paid Ads](https://github.com/jawadbuilds/claude-for-paid-ads).

<p align="center"><img src="docs/footer.png" alt="See you next month. It also runs on your last 30 days."></p>

<p align="center"><sub>An unofficial fan project. Not affiliated with Anthropic or Spotify.</sub></p>
