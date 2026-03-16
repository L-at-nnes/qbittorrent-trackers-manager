# qBittorrent Trackers Manager

[Version française](README_fr.md)

Bulk tracker management tool for qBittorrent WebUI.

This project adds a clean dark panel that lets you target torrents by category, tag, and tracker match, then run bulk tracker operations.

## Features

- Bulk target torrents by one or multiple categories.
- Bulk target torrents by one or multiple tags.
- Filter torrents by tracker URL substring (for example, one tracker across all torrents).
- Bulk actions:
  - Add trackers
  - Remove trackers
  - Replace trackers
- Dry-run mode to preview actions before any API change.
- Log panel with operation status and errors.

## Why a userscript

qBittorrent WebUI does not provide a native plugin marketplace like a browser.

A userscript is a practical way to add features directly to the existing WebUI without forking qBittorrent.

## Requirements

- qBittorrent with WebUI enabled.
- A browser with a userscript manager:
  - Tampermonkey
  - Violentmonkey
  - Greasemonkey

## Installation

1. Install a userscript manager extension in your browser.
2. Open the script file:
   - `qbt-trackers-manager.user.js`
3. Create a new userscript in your extension and paste the file content.
4. Save and enable the script.
5. Open qBittorrent WebUI and log in.

## Usage

1. Open qBittorrent WebUI.
2. Click **Trackers Manager** (floating button, bottom-right).
3. Select one or more categories and/or tags.
4. Optional: set `Filter torrents by tracker contains` to focus on one tracker across all torrents.
5. Fill tracker lists:
   - **Old list**: trackers to remove or replace from
   - **New list**: trackers to add or replace to
6. Keep **Dry run** enabled first.
7. Click **Add**, **Remove**, or **Replace**.
8. Review logs and target count.
9. Disable dry-run when ready and run again.

## Notes

- For remove/replace, matching uses exact URL or substring matching.
- Some qBittorrent API endpoints are per-torrent operations (notably remove), so large batches can take time.
- The script cache is refreshed after each successful action.

## Safety

- Start with small category/tag selections.
- Always run dry-run first.
- Keep a list of known-good trackers to restore quickly.

## Compatibility

- Tested against recent qBittorrent WebUI versions.
- The script includes a fallback add mode for API variants that differ on `hash` / `hashes` handling.

## Project structure

- `qbt-trackers-manager.user.js`: main plugin script.
- `README.md`: English documentation.
- `README_fr.md`: French documentation.

## Roadmap ideas

- Presets for tracker lists.
- Include/exclude regex filter mode.
- Operation history export.
