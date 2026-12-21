const $ = id => document.getElementById(id);

let music = null;
let connected = false;
let selectedPlaylist = null;
let mode = "plain";
let lyrics = [];
let studioRows = [];
let shuffle = false;
let repeat = 0;
let recent = [];
let libraryItems = [];
let playbackTimer = null;
let isSeeking = false;

const TOKEN_ENDPOINT = "https://lyricstage-token.b9nnpnvrdm.workers.dev/";
const APP_ICON = "https://b9nnpvrdm-wq.github.io/LyricStage/icon.svg";

function page(name) {
  document.querySelectorAll(".page").forEach(el => el.classList.toggle("active", el.id === "page-" + name));
  document.querySelectorAll(".nav").forEach(el => el.classList.toggle("active", el.dataset.page === name));
  const titles = {
    home: "Good music starts here.", search: "Find your next favourite.",
    discover: "Explore a sound.", library: "Your music library.",
    lyrics: "Follow every word.", studio: "Make lyrics karaoke-ready.",
    about: "A better way to listen."
  };
  $("page-title").textContent = titles[name] || "LyricStage";
}

document.querySelectorAll(".nav").forEach(button => button.addEventListener("click", () => page(button.dataset.page)));
document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => page(button.dataset.go)));

function time(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

function artURL(item, size = 180) {
  const artwork = item?.attributes?.artwork || item?.artwork;
  if (!artwork?.url) return "";
  return artwork.url.replace("{w}", String(size)).replace("{h}", String(size));
}

function setArtwork(url) {
  const box = $("artwork");
  box.replaceChildren();
  if (!url) {
    box.textContent = "♫";
    return;
  }
  const image = document.createElement("img");
  image.alt = "Album artwork";
  image.src = url;
  box.append(image);
}

function playerTime() {
  const player = music?.player;
  const value = Number(player?.currentPlaybackTime);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function playerDuration() {
  const value = Number(music?.player?.currentPlaybackDuration);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function updatePlayer() {
  if (!music?.player) return;
  const player = music.player;
  const item = player.nowPlayingItem;
  const current = playerTime();
  const duration = playerDuration();

  $("np-title").textContent = item?.title || item?.attributes?.name || "Nothing playing";
  $("np-artist").textContent = item?.artistName || item?.attributes?.artistName || "Choose a track to begin";
  $("mobile-title").textContent = $("np-title").textContent;
  $("mobile-artist").textContent = $("np-artist").textContent;
  setArtwork(artURL(item, 700));

  $("elapsed").textContent = time(current);
  $("duration").textContent = time(duration);
  const seek = $("seek");
  if (!isSeeking) {
    seek.max = String(duration || 100);
    seek.value = String(duration ? Math.min(current, duration) : 0);
  }

  const playing = player.isPlaying;
  $("np-play").textContent = playing ? "Ⅱ" : "▶";
  $("mobile-play").textContent = playing ? "Ⅱ" : "▶";
  $("np-play").title = playing ? "Pause" : "Play";
  $("mobile-play").title = playing ? "Pause" : "Play";

  renderLyrics(current);
  renderQueue();
}

function listenPlayer() {
  if (!music) return;
  const events = [
    "playbackTimeDidChange", "playbackStateDidChange",
    "nowPlayingItemDidChange", "mediaItemDidChange",
    "queueItemsDidChange", "shuffleModeDidChange", "repeatModeDidChange"
  ];
  events.forEach(event => {
    try { music.addEventListener(event, updatePlayer); } catch (error) { console.debug("MusicKit event unavailable:", event, error); }
  });
  if (playbackTimer) clearInterval(playbackTimer);
  playbackTimer = setInterval(updatePlayer, 250);
  updatePlayer();
}

async function connect() {
  const button = $("connect");
  button.disabled = true;
  button.textContent = "Connecting…";
  try {
    if (!window.MusicKit) throw new Error("Apple Music is still loading. Refresh and try again.");
    const response = await fetch(TOKEN_ENDPOINT, { cache: "no-store" });
    if (!response.ok) throw new Error("Token service returned " + response.status);
    const tokenPayload = await response.json();
    if (!tokenPayload.token) throw new Error("The token service did not return a developer token.");

    await MusicKit.configure({
      developerToken: tokenPayload.token,
      app: { name: "LyricStage", build: "2.1.0", icon: APP_ICON },
      features: ["player-accurate-timing", "api-data-store", "api-session-storage"],
      suppressErrorDialog: false
    });
    music = MusicKit.getInstance();
    await music.authorize();
    connected = true;
    button.textContent = "Apple Music connected ✓";
    button.classList.add("connected");
    $("connection-label").textContent = "Apple Music connected";
    listenPlayer();
    await loadPlaylists();
  } catch (error) {
    connected = false;
    button.disabled = false;
    button.textContent = "Connect Apple Music";
    alert("Apple Music connection failed: " + (error?.message || error));
  }
}

$("connect").addEventListener("click", connect);

function itemField(item, ...keys) {
  for (const key of keys) {
    const value = item?.[key] ?? item?.attributes?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return "";
}

function makeTrackCard(item, type = "song") {
  const row = document.createElement("div");
  row.className = "track";
  row.dataset.id = item.id || "";

  const image = document.createElement("img");
  image.className = "cover";
  image.alt = "";
  image.loading = "lazy";
  image.src = artURL(item) || "";

  const info = document.createElement("div");
  info.className = "track-info";
  const title = document.createElement("strong");
  title.textContent = itemField(item, "name", "title") || "Untitled";
  const subtitle = document.createElement("small");
  subtitle.textContent = itemField(item, "artistName", "curatorName") || (type === "playlist" ? "Playlist" : type);
  info.append(title, subtitle);

  const actions = document.createElement("div");
  actions.className = "track-actions";
  const play = document.createElement("button");
  play.className = "button";
  play.type = "button";
  play.textContent = "Play";
  play.addEventListener("click", event => {
    event.stopPropagation();
    playItem(item, type);
  });
  actions.append(play);
  row.append(image, info, actions);

  if (type === "playlist") {
    row.tabIndex = 0;
    row.setAttribute("role", "button");
    row.setAttribute("aria-label", "Select playlist " + title.textContent);
    const select = () => selectPlaylist(item.id);
    row.addEventListener("click", event => {
      if (!event.target.closest("button")) select();
    });
    row.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select();
      }
    });
  }
  return row;
}

function selectPlaylist(id) {
  selectedPlaylist = id;
  $("library-playlists").querySelectorAll(".track").forEach(row => {
    const selected = row.dataset.id === id;
    row.classList.toggle("selected", selected);
    row.setAttribute("aria-pressed", String(selected));
  });
  const selected = libraryItems.find(item => item.id === id);
  $("selected-playlist-name").textContent = itemField(selected, "name", "title") || "Playlist selected";
  $("play-selected-playlist").disabled = !selected;
  $("selected-playlist-bar").hidden = !selected;
}

async function playItem(item, type = "song") {
  if (!music) {
    alert("Connect Apple Music first.");
    return;
  }
  try {
    if (type === "playlist" && String(item.type || "").startsWith("library-")) {
      await playLibraryPlaylist(item);
    } else if (type === "playlist") {
      await music.setQueue({ playlist: item.id });
    } else if (type === "album") {
      await music.setQueue({ album: item.id });
    } else {
      await music.setQueue({ song: item.id });
    }
    await music.player.play();
    recent = [item, ...recent.filter(entry => entry.id !== item.id)].slice(0, 8);
    renderRecent();
    updatePlayer();
  } catch (error) {
    if (error?.name === "AbortError") {
      console.warn("Apple Music cancelled the playback request.", error);
      return;
    }
    console.error("Playback failed", error);
    alert("Apple Music couldn't start this item: " + (error?.message || error));
  }
}

async function playLibraryPlaylist(playlist) {
  const playParams = playlist.playParams || playlist.attributes?.playParams || {};
  const catalogID = playParams.globalId || playParams.globalID;

  // A library playlist ID is not a catalogue playlist ID. Use its catalogue
  // counterpart when Apple provides one; otherwise queue its library tracks.
  if (catalogID) {
    await music.setQueue({ playlist: catalogID });
    return;
  }

  let response;
  try {
    response = await music.api.library.playlist(playlist.id, { include: "tracks" });
  } catch (error) {
    response = await music.api.library.playlistRelationship(playlist.id, "tracks");
  }

  const resource = response?.data?.[0] || response?.data || response;
  let tracks = resource?.relationships?.tracks?.data || response?.data?.data || [];
  if (!Array.isArray(tracks) || tracks.length === 0) {
    const relationship = await music.api.library.playlistRelationship(playlist.id, "tracks");
    tracks = relationship?.data?.data || relationship?.data || [];
  }
  if (!Array.isArray(tracks) || tracks.length === 0) {
    throw new Error("Apple Music returned this playlist, but no playable tracks were available.");
  }
  await music.setQueue({ items: tracks });
}

async function search(query, container) {
  if (!music) {
    alert("Connect Apple Music first.");
    return;
  }
  container.replaceChildren();
  container.classList.remove("empty");
  const loading = document.createElement("p");
  loading.className = "muted";
  loading.textContent = "Searching Apple Music…";
  container.append(loading);
  try {
    const response = await music.api.search(query, { types: "songs,albums,playlists", limit: 25 });
    console.log("LyricStage Apple Music search response:", response);
    container.replaceChildren();
    // MusicKit response wrappers vary by version: support direct groups and
    // JSON:API-style data/results wrappers.
    const results = response?.data?.results || response?.results || response?.data || response || {};
    const resources = value => {
      if (Array.isArray(value)) return value;
      if (Array.isArray(value?.data)) return value.data;
      if (Array.isArray(value?.data?.data)) return value.data.data;
      return [];
    };
    const groups = [
      ["Songs", resources(results.songs), "song"],
      ["Albums", resources(results.albums), "album"],
      ["Playlists", resources(results.playlists), "playlist"]
    ];
    for (const [label, items, type] of groups) {
      if (!items.length) continue;
      const heading = document.createElement("h3");
      heading.textContent = label;
      container.append(heading);
      items.forEach(item => container.append(makeTrackCard(item, type)));
    }
    if (!container.children.length) {
      container.classList.add("empty");
      container.textContent = "No results found.";
    }
  } catch (error) {
    container.classList.add("empty");
    container.textContent = "Search failed: " + (error?.message || error);
  }
}

$("search-form").addEventListener("submit", event => {
  event.preventDefault();
  const query = $("search-input").value.trim();
  if (query) search(query, $("search-results"));
});

document.querySelectorAll(".genre").forEach(button => {
  button.addEventListener("click", () => {
    page("discover");
    search(button.dataset.query, $("discover-results"));
  });
});

async function loadPlaylists() {
  if (!music) return;
  const box = $("library-playlists");
  box.replaceChildren();
  box.classList.add("empty");
  box.textContent = "Loading your playlists…";
  $("selected-playlist-bar").hidden = true;
  $("play-selected-playlist").disabled = true;
  try {
    const response = await music.api.library.playlists({ limit: 100 });
    // MusicKit's library endpoints return the resource array in data. Keep
    // compatibility with wrappers that expose the JSON:API data one level deeper.
    const playlistData = Array.isArray(response) ? response
      : Array.isArray(response?.data) ? response.data
      : Array.isArray(response?.data?.data) ? response.data.data
      : Array.isArray(response?.results?.data) ? response.results.data
      : [];
    libraryItems = playlistData;
    box.replaceChildren();
    box.classList.toggle("empty", libraryItems.length === 0);
    if (!libraryItems.length) {
      box.textContent = "No library playlists found.";
      return;
    }
    libraryItems.forEach(item => box.append(makeTrackCard(item, "playlist")));
    if (selectedPlaylist && libraryItems.some(item => item.id === selectedPlaylist)) {
      selectPlaylist(selectedPlaylist);
    } else {
      selectedPlaylist = null;
    }
  } catch (error) {
    box.classList.add("empty");
    box.textContent = "Couldn't load your playlists: " + (error?.message || error);
  }
}

$("refresh-library").addEventListener("click", loadPlaylists);
$("play-selected-playlist").addEventListener("click", () => {
  const item = libraryItems.find(entry => entry.id === selectedPlaylist);
  if (item) playItem(item, "playlist");
});

$("np-play").addEventListener("click", () => {
  if (!music) return;
  music.player.isPlaying ? music.player.pause() : music.player.play();
});
$("mobile-play").addEventListener("click", () => $("np-play").click());
$("np-next").addEventListener("click", () => music?.player.skipToNextItem());
$("np-previous").addEventListener("click", () => music?.player.skipToPreviousItem());

$("seek").addEventListener("input", event => {
  isSeeking = true;
  const value = Number(event.target.value);
  $("elapsed").textContent = time(value);
});
$("seek").addEventListener("change", async event => {
  const value = Number(event.target.value);
  try {
    if (music && Number.isFinite(value)) await music.player.seekToTime(value);
  } catch (error) {
    console.error("Seeking failed", error);
  } finally {
    isSeeking = false;
    updatePlayer();
  }
});

$("shuffle").addEventListener("click", () => {
  if (!music) return;
  shuffle = !shuffle;
  music.player.shuffle = shuffle;
  $("shuffle").classList.toggle("active", shuffle);
  $("shuffle").textContent = shuffle ? "⤨ Shuffle on" : "⤨ Shuffle";
});
$("repeat").addEventListener("click", () => {
  if (!music) return;
  repeat = (repeat + 1) % 3;
  music.player.repeatMode = repeat;
  $("repeat").textContent = ["↻ Repeat off", "↻ Repeat all", "↻ Repeat one"][repeat];
});

$("share").addEventListener("click", async () => {
  const item = music?.player?.nowPlayingItem;
  const title = item?.title || "LyricStage";
  const url = item?.url || location.href;
  try {
    if (navigator.share) await navigator.share({ title: "Listening on LyricStage", text: title, url });
    else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      $("share").textContent = "✓ Copied";
      setTimeout(() => $("share").textContent = "↗ Share", 1600);
    }
  } catch (error) {
    if (error?.name !== "AbortError") console.warn("Share unavailable", error);
  }
});

function renderQueue() {
  const box = $("queue-list");
  if (!box || !music?.player?.queue) return;
  const items = music.player.queue.items || [];
  const currentIndex = Number(music.player.nowPlayingItemIndex ?? music.player.queue.position ?? -1);
  const upcoming = items.slice(Math.max(0, currentIndex + 1), Math.max(0, currentIndex + 5));
  $("queue-count").textContent = items.length + " items";
  box.replaceChildren();
  if (!upcoming.length) {
    box.textContent = items.length ? "Nothing else queued." : "Your queue will appear here.";
    return;
  }
  upcoming.forEach(item => {
    const line = document.createElement("div");
    line.className = "queue-item";
    const title = document.createElement("strong");
    title.textContent = item.title || item.attributes?.name || "Unknown track";
    const artist = document.createElement("small");
    artist.textContent = item.artistName || item.attributes?.artistName || "";
    line.append(title, artist);
    box.append(line);
  });
}

function renderRecent() {
  const box = $("recent");
  box.replaceChildren();
  if (!recent.length) {
    box.className = "track-list empty";
    box.textContent = "Search for a track and it will appear here.";
    return;
  }
  box.className = "track-list";
  recent.forEach(item => box.append(makeTrackCard(item, "song")));
}

$("lyrics-file").addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const xml = new DOMParser().parseFromString(await file.text(), "application/xml");
    if (xml.querySelector("parsererror")) throw new Error("Invalid TTML file.");
    lyrics = [...xml.getElementsByTagNameNS("*", "p")].map(paragraph => ({
      text: paragraph.textContent.trim(),
      start: parseTime(paragraph.getAttribute("begin")),
      end: parseTime(paragraph.getAttribute("end")),
      words: [...paragraph.getElementsByTagNameNS("*", "span")].map(span => ({
        text: span.textContent.trim(),
        start: parseTime(span.getAttribute("begin")),
        end: parseTime(span.getAttribute("end"))
      }))
    })).filter(line => line.text);
    renderLyrics();
  } catch (error) {
    alert("Couldn't load TTML: " + (error?.message || error));
  }
});

function parseTime(value) {
  if (!value) return 0;
  const parts = value.split(":");
  return parts.length === 3
    ? Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2])
    : parts.length === 2
      ? Number(parts[0]) * 60 + Number(parts[1])
      : Number.parseFloat(value) || 0;
}

document.querySelectorAll(".mode").forEach(button => {
  button.addEventListener("click", () => {
    mode = button.dataset.mode;
    document.querySelectorAll(".mode").forEach(el => el.classList.toggle("active", el === button));
    renderLyrics();
  });
});

function renderLyrics(now = playerTime()) {
  const box = $("lyrics-view");
  if (!box) return;
  if (!lyrics.length) {
    box.innerHTML = '<p class="placeholder">Import a TTML file to see synced lyrics here.</p>';
    return;
  }
  let active = lyrics.findIndex(line => now >= line.start && (!line.end || now < line.end));
  if (active < 0) active = lyrics.reduce((best, line, index) => line.start <= now ? index : best, -1);
  box.replaceChildren();
  for (let index = Math.max(0, active - 1); index < Math.min(lyrics.length, active + 3); index++) {
    const line = lyrics[index];
    const paragraph = document.createElement("p");
    paragraph.className = "lyric-line" + (index === active ? " current" : "");
    if (mode === "karaoke" && line.words.length) {
      line.words.forEach((word, wordIndex) => {
        const span = document.createElement("span");
        span.className = "lyric-word " + (now >= word.end ? "done" : now >= word.start ? "active" : "waiting");
        span.textContent = word.text;
        paragraph.append(span);
        if (wordIndex !== line.words.length - 1) paragraph.append(document.createTextNode(" "));
      });
    } else {
      paragraph.textContent = line.text;
    }
    box.append(paragraph);
  }
}

$("studio-audio").addEventListener("change", event => {
  const file = event.target.files?.[0];
  if (file) $("studio-player").src = URL.createObjectURL(file);
});
$("studio-player").addEventListener("timeupdate", () => {
  $("studio-time").textContent = $("studio-player").currentTime.toFixed(3) + "s";
});
$("build-timings").addEventListener("click", () => {
  studioRows = $("studio-lyrics").value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(text => ({ text, start: 0 }));
  renderStudioRows();
});

function renderStudioRows() {
  const box = $("studio-rows");
  box.replaceChildren();
  studioRows.forEach(line => {
    const row = document.createElement("div");
    row.className = "timing-row";
    const label = document.createElement("span");
    label.textContent = line.text;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.step = "0.001";
    input.value = line.start.toFixed(3);
    input.setAttribute("aria-label", "Start time in seconds");
    input.addEventListener("change", () => line.start = Math.max(0, Number(input.value) || 0));
    const stamp = document.createElement("button");
    stamp.className = "button";
    stamp.type = "button";
    stamp.textContent = "Stamp";
    stamp.addEventListener("click", () => {
      line.start = $("studio-player").currentTime;
      input.value = line.start.toFixed(3);
    });
    row.append(label, input, stamp);
    box.append(row);
  });
  $("export-ttml").disabled = !studioRows.length;
}

$("export-ttml").addEventListener("click", () => {
  const sorted = [...studioRows].sort((a, b) => a.start - b.start);
  const body = sorted.map((line, index) =>
    '<p begin="' + line.start.toFixed(3) + '"' +
    (sorted[index + 1] ? ' end="' + sorted[index + 1].start.toFixed(3) + '"' : "") +
    ">" + escapeXML(line.text) + "</p>"
  ).join("\n");
  const blob = new Blob([
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<tt xmlns="http://www.w3.org/ns/ttml" xml:lang="en"><body><div>' +
    body + "</div></body></tt>"
  ], { type: "application/ttml+xml" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "lyrics.ttml";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function escapeXML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[character]);
}

document.addEventListener("musickitloaded", () => {
  if (!$("connect").classList.contains("connected")) $("connect").disabled = false;
});
