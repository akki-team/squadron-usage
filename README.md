# Usage

A [Squadron](https://github.com/akki-team/squadron) extension that shows what used your Claude Code tokens, across every project on this machine. It takes over the Usage page that Squadron used to have.

## Use

Open it from the Squadron menu: **Usage**. It opens in a maximized window of its own and reads your Claude Code transcripts; the first time can take a moment.

- **Tiles**: tokens used, share re-read from cache, tokens per active day and tokens written by Claude, over 7, 30 or 90 days.
- **Tokens per day**: click a day to narrow the whole page to it, click it again or × to go back to the period.
- **What stands out**: turns with more than 200k tokens of context, large outputs kept in context for many turns, the advisor, tool output, hooks and reminders, and plugins loaded but never called. Each one opens its details or shows its group in the breakdown.
- **Where it went**: tokens by source, project, model, context size or hour of day. A source opens to its items.

The extension only reads. To compact at 200k, click the context gauge of any agent, then Auto-compaction. To disable a plugin, go to Settings › Plugins.

The page follows the language of your system, English or French.

## What it asks Squadron for

- `usage: stats`: Claude Code's statistics over the last 92 days, the same as Squadron's former Usage page: tokens per hour by kind, source, project, model, context size and tool call; the sessions with their project folder, title, tokens and dates; the large outputs Claude read again, with their label and project folder; the installed plugins, whether they are enabled and how many hooks they have; and the auto-compact threshold set in Squadron. Project folders, session titles and the labels of large outputs come in clear, to show them on the page.

It runs no program and reaches no network. It keeps nothing: the statistics are read again each time the window opens.

Needs Squadron 0.72.0 or later, the first release with extension API 1.21.

## Build

```sh
rustup target add wasm32-wasip2
cargo build --release --target wasm32-wasip2
```

Then add this folder in Settings › Extensions › Add an extension › A folder on this computer.

## Credits

DM Sans and DM Mono (SIL Open Font License, `panel/fonts/`) are bundled for the panel.
