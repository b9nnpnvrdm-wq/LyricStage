# LyricStage

LyricStage is an Apple Music-powered listening interface with a companion native SwiftUI project (kept outside this repository).

## Web app
- Apple MusicKit JS catalogue search, library playlist browsing and playback.
- One MusicKit player drives the Now Playing panel, progress bar, seek control and lyric timing. Local-file playback is a separate mode.
- Search across songs, albums and playlists; explore genre/mood starting points.
- Plain and word-timed karaoke lyric display using user-imported TTML.
- TTML Studio for manually timing user-provided lyrics and exporting TTML.
- Share the currently playing item where browser sharing is supported.

## Run locally
Serve this folder with `python3 -m http.server 8000`, then open `http://localhost:8000`.

## Apple Music
The web app obtains a short-lived developer token from the private Cloudflare Worker configured for this project. Never place the MusicKit private signing key in this repository. Users must authorise Apple Music and meet Apple's subscription requirements for full playback.

## Native app
The separate `LyricStageNative-Xcode.zip` project is intentionally not committed here. It uses MusicKit for Swift and omits persistent recommendations/social data. See its README for setup and platform notes.

## Limits
- The web build does not have a backend. Social accounts, shared feeds, cross-device recommendation history and real-time friend activity are not implemented.
- Genre exploration is catalogue search, not a personalised recommendation algorithm.
- TTML is user-supplied; LyricStage does not fetch or reproduce copyrighted lyrics.
- Apple Music crossfade and audio processing are not promised because MusicKit controls the protected stream.
- Apple TV, visionOS and watchOS need device/simulator validation in Xcode.
