# LyricStage

A static browser karaoke player with two modes:

- **Player:** open a local audio file and a matching `.ttml` file to display synchronised lyrics.
- **Apple Music:** connect using your own Apple Music developer token, search the catalogue and play tracks with MusicKit JS.
- **TTML Studio:** load an audio file, paste lyrics you have permission to use, stamp each line at the current playback position, and export a `.ttml` file.

## Run locally

No build tools or server are required. Open `index.html` in a modern browser. For the most consistent browser behaviour, serve the folder locally:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Apple Music setup

Apple Music integration requires an Apple Developer account, a MusicKit identifier, and a signed Apple Music developer token. Paste the token into the Apple Music panel. Users also need an active Apple Music subscription for playback. Do not commit a private signing key or long-lived secrets to this repository. For a public deployment, generate short-lived developer tokens on a secure server rather than embedding signing credentials in client-side JavaScript.

See [Apple MusicKit JS documentation](https://developer.apple.com/documentation/musickitjs).

## TTML notes

The player reads timed `<p>` elements using TTML `begin` and optional `end` attributes. The generator exports line-level timing. It does not fetch or reproduce copyrighted lyrics: paste lyrics you wrote, licensed, or otherwise have permission to use.

## Deploy with GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository, open **Settings → Pages**.
3. Choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
4. Wait for the Pages URL to appear.

## Current scope

This is a client-side prototype. Apple Music playback is separate from the local HTML audio player; local TTML synchronisation is designed for local audio files. Word-level highlighting, cloud lyric storage, and server-side lyric generation are not included yet.
