# Wrapped for Claude Code

Your year in Claude Code as a story you tap through. Type `/wrapped` and it reads the history already on your computer, then shows your hours, your top model, five trading cards, your relationship status with Claude, your Claude age, your year as a book and a receipt you can post.

It runs on your computer and uploads nothing.

![Six slides: cover, hours, a trading card, relationship status, the book and the share card](docs/hero.png)

The screenshots on this page use a made-up person called Alex. Yours will show your own numbers.

## What is inside

| | | | |
|:---:|:---:|:---:|:---:|
| <img src="docs/hours.png" width="190" alt="Hours with Claude"> | <img src="docs/top-model.png" width="190" alt="Top model"> | <img src="docs/card-skill.png" width="190" alt="A trading card for the top skill"> | <img src="docs/status.png" width="190" alt="Relationship status"> |
| Hours, after you guess | Top model | Trading cards | Relationship status |
| <img src="docs/age.png" width="190" alt="Claude age"> | <img src="docs/months.png" width="190" alt="Month by month"> | <img src="docs/book.png" width="190" alt="Your year as a book"> | <img src="docs/receipt.png" width="190" alt="The receipt"> |
| Claude age | Month by month | Your year as a book | The receipt |

- **Trading cards.** One card each for your top model, skill, connector, tool and habit. Each has its own stats and a rarity, and each saves as a picture.
- **Relationship status.** One of six: Married, It's complicated, Open relationship, Long distance, Situationship or Honeymoon phase. The slide shows the two numbers that decided it.
- **Claude age.** You guess first. The page then shows the age it worked out from your manners, your bedtime and your patience.
- **Your year as a book.** Claude writes the title and the back-cover line from your stats.
- **Month by month.** Every month gets a name, such as "The video month".
- **The receipt.** Your year as a till receipt: prompts, tool calls, helper agents, lines written and the number of times you said please.
- **Sound.** A small synth made in the browser plays along, and the lines in the background move with it.

It also covers your first prompt, days active, your longest run of days, what you used Claude for, your biggest project, your busiest hour and your biggest day.

## Install

You need [Claude Code](https://claude.com/claude-code) and Node 18 or newer. Check with `node --version`.

Open Claude Code and paste this:

```
Install the skill from https://github.com/jawadbuilds/wrapped-for-claude-code into my ~/.claude/skills/wrapped folder
```

Or clone it yourself.

Mac or Linux:

```bash
git clone https://github.com/jawadbuilds/wrapped-for-claude-code ~/.claude/skills/wrapped
```

Windows (PowerShell):

```powershell
git clone https://github.com/jawadbuilds/wrapped-for-claude-code "$env:USERPROFILE\.claude\skills\wrapped"
```

## Run

Start a new Claude Code chat and type:

```
/wrapped
```

Claude scans your history, writes your book title and month names, builds the page and opens it in your browser. Turn the sound on and tap through.

You can also run it without Claude. You get the same page with built-in lines in place of the ones Claude writes.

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

The page is one file, so you can open it again any time.

## Only a month of history?

Claude Code clears sessions older than 30 days unless you tell it to keep them. Two things help:

1. Run `/wrapped` with `--days 30` and treat it as your month. It works the same way.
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

- **Hours** are minutes in which a session was active. Any pause longer than five minutes is left out, and sessions running side by side count once.
- **Prompts** are messages you typed. Tool results, scheduled runs and messages from other sessions are left out.
- **Relationship status** is the highest of six scores. They use your active days, your top model's share, answers you stopped halfway, how many models you use, helper agents, late-night prompts and session length.
- **Claude age** is a joke number. It starts at 34. Politeness, long prompts and planning add years. Late nights, capitals and stopping answers take years away.
- **Words written back** is output tokens times 0.75, a rough rule.

There is no cost estimate and no "top percent of users" figure, because neither can be worked out honestly from local files.

## Credits

- The idea of a Wrapped for Claude Code comes from [nateherkai/claude-wrapped](https://github.com/nateherkai/claude-wrapped). This project is written from scratch and shares no code with it.
- Fonts: Poppins and Lora, both under the SIL Open Font License.

Made by [@marketing_with_ai_](https://www.instagram.com/marketing_with_ai_/). More free kits at [github.com/jawadbuilds](https://github.com/jawadbuilds), including [Claude for Paid Ads](https://github.com/jawadbuilds/claude-for-paid-ads).

An unofficial fan project. Not affiliated with Anthropic or Spotify.

## License

MIT for the code. The fonts keep their own licence, see `assets/fonts/README.md`.
