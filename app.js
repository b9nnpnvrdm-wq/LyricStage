const $ = id => document.getElementById(id);
const audio = $("audio");
let localLyrics = [], studioLines = [], appleMusic = null, appleMode = false;

document.querySelectorAll(".nav-btn").forEach(btn => btn.addEventListener("click", () => {
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b === btn));
  $("player-page").classList.toggle("hidden", btn.dataset.page !== "player");
  $("generator-page").classList.toggle("hidden", btn.dataset.page !== "generator");
}));
document.querySelectorAll(".source-tab").forEach(btn => btn.addEventListener("click", () => {
  document.querySelectorAll(".source-tab").forEach(b => b.classList.toggle("active", b === btn));
  $("local-source").classList.toggle("hidden", btn.dataset.source !== "local");
  $("apple-source").classList.toggle("hidden", btn.dataset.source !== "apple");
}));

function stamp(seconds) {
  const ms = Math.round(seconds * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000), milli = ms % 1000;
  return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}.${String(milli).padStart(3,"0")}`;
}
function seconds(value) {
  const p = value.trim().split(":");
  if (p.length === 3) return Number(p[0])*3600 + Number(p[1])*60 + Number(p[2]);
  if (p.length === 2) return Number(p[0])*60 + Number(p[1]);
  return Number(value) || 0;
}
function safeText(value) { return value.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c])); }

$("audio-file").addEventListener("change", e => {
  const file = e.target.files[0]; if (!file) return;
  audio.src = URL.createObjectURL(file); audio.load();
  $("track-title").textContent = file.name.replace(/\.[^.]+$/, "");
  $("track-artist").textContent = "Local audio file";
  $("file-status").textContent = `${file.name} loaded`;
  appleMode = false;
});
$("ttml-file").addEventListener("change", async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    localLyrics = parseTTML(await file.text());
    $("file-status").textContent = `${file.name} · ${localLyrics.length} timed lines loaded`;
    renderLyrics();
  } catch (err) { $("file-status").textContent = "Could not read this TTML file: " + err.message; }
});
function parseTTML(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Invalid XML");
  const nodes = [...doc.getElementsByTagNameNS("*","p")];
  return nodes.map(node => ({text:node.textContent.trim(), start:seconds(node.getAttribute("begin") || "0"), end:seconds(node.getAttribute("end") || "0")})).filter(x => x.text);
}
function renderLyrics() {
  const now = audio.currentTime || 0;
  if (!localLyrics.length) return;
  let active = localLyrics.findIndex(x => now >= x.start && (!x.end || now < x.end));
  if (active < 0) active = localLyrics.reduce((best,x,i) => x.start <= now ? i : best, -1);
  const stage = $("lyrics-stage"); stage.innerHTML = "";
  const from = Math.max(0, active - 1), to = Math.min(localLyrics.length, active + 3);
  for (let i=from;i<to;i++) {
    const p=document.createElement("p"); p.className="lyric-line "+(i===active?"current":i<active?"past":"future"); p.textContent=localLyrics[i].text; stage.append(p);
  }
  $("lyric-state").textContent = active >= 0 ? `Line ${active+1} of ${localLyrics.length}` : "Waiting for lyrics";
}
audio.addEventListener("timeupdate", () => {
  renderLyrics();
  $("time-label").textContent = `${stamp(audio.currentTime).slice(3,8)} / ${Number.isFinite(audio.duration)?stamp(audio.duration).slice(3,8):"00:00"}`;
});
audio.addEventListener("loadedmetadata", () => $("time-label").textContent = `00:00 / ${stamp(audio.duration).slice(3,8)}`);

// Fetch a short-lived developer token from the private Cloudflare Worker.
const TOKEN_ENDPOINT = "https://lyricstage-token.b9nnpnvrdm.workers.dev/";
const APP_ICON = "https://b9nnpnvrdm-wq.github.io/LyricStage/icon.svg";

$("connect-apple").addEventListener("click", async () => {
  const button = $("connect-apple");
  button.disabled = true;
  button.textContent = "Connecting…";
  try {
    const response = await fetch(TOKEN_ENDPOINT);
    if (!response.ok) throw new Error("Token service returned " + response.status);
    const result = await response.json();
    if (!result.token) throw new Error("Token service did not return a token");

    await new Promise((resolve,reject) => {
      if (window.MusicKit) resolve();
      else {
        const start=Date.now();
        const timer=setInterval(()=>{
          if(window.MusicKit){clearInterval(timer);resolve();}
          else if(Date.now()-start>10000){clearInterval(timer);reject(new Error("MusicKit did not load"));}
        },100);
      }
    });

    await MusicKit.configure({
      developerToken: result.token,
      app: {name:"LyricStage",build:"1.0.0",icon:APP_ICON}
    });
    appleMusic = MusicKit.getInstance();
    await appleMusic.authorize();
    button.textContent = "Connected ✓";
    $("playlist-section").classList.remove("hidden");
    await loadLibraryPlaylists();
  } catch(e) {
    button.disabled = false;
    button.textContent = "Connect Apple Music";
    alert("Apple Music connection failed: " + e.message);
  }
});

$("refresh-playlists").addEventListener("click", loadLibraryPlaylists);

async function loadLibraryPlaylists() {
  const box = $("apple-playlists");
  box.textContent = "Loading your playlists…";
  try {
    const response = await appleMusic.api.music("/v1/me/library/playlists", {limit:100});
    const playlists = response.data?.data || [];
    box.innerHTML = "";
    if (!playlists.length) {
      box.textContent = "No playlists found in your library.";
      return;
    }
    playlists.forEach(playlist => {
      const row = document.createElement("div");
      row.className = "result";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      const detail = document.createElement("small");
      const play = document.createElement("button");
      title.textContent = playlist.attributes?.name || "Untitled playlist";
      detail.textContent = "Your library";
      play.className = "button";
      play.textContent = "Play";
      info.append(title, detail);
      row.append(info, play);
      box.append(row);
      play.addEventListener("click", async () => {
        try {
          await appleMusic.setQueue({url: playlist.href});
          await appleMusic.play();
          $("track-title").textContent = title.textContent;
          $("track-artist").textContent = "Apple Music playlist";
          appleMode = true;
        } catch(error) {
          alert("Couldn't play this playlist: " + error.message);
        }
      });
    });
  } catch(error) {
    box.textContent = "Couldn't load playlists: " + error.message;
  }
}

$("search-apple").addEventListener("click", async () => {
  if (!appleMusic) return alert("Connect Apple Music first.");
  const q=$("apple-search").value.trim(); if(!q)return;
  const box=$("apple-results"); box.textContent="Searching…";
  try {
    const data=await appleMusic.api.music(`/v1/catalog/${appleMusic.storefrontId}/search`,{term:q,types:"songs",limit:12});
    box.innerHTML="";
    (data.data.results.songs?.data || []).forEach(song=>{
      const row=document.createElement("div");row.className="result";
      const img=document.createElement("img");img.src=song.attributes.artwork.url.replace("{w}","100").replace("{h}","100");
      const info=document.createElement("div"), title=document.createElement("strong"), artist=document.createElement("small"), play=document.createElement("button");
      title.textContent=song.attributes.name;artist.textContent=song.attributes.artistName;play.className="button";play.textContent="Play";
      info.append(title,artist);row.append(img,info,play);box.append(row);
      play.addEventListener("click",async()=>{await appleMusic.setQueue({song:song.id});await appleMusic.play();$("track-title").textContent=song.attributes.name;$("track-artist").textContent=song.attributes.artistName;appleMode=true;});
    });
    if(!box.children.length)box.textContent="No songs found.";
  } catch(e){box.textContent="Search failed: "+e.message;}
});

// TTML Studio: timestamps are stamped from the audio playhead.
const studioAudio=$("studio-player");
$("studio-audio").addEventListener("change",e=>{const f=e.target.files[0];if(f)studioAudio.src=URL.createObjectURL(f)});
studioAudio.addEventListener("timeupdate",()=> $("studio-time").textContent=stamp(studioAudio.currentTime));
$("build-lines").addEventListener("click",()=>{
  studioLines=$("lyrics-input").value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(text=>({text,start:0}));
  renderTimingRows();
});
function renderTimingRows(){
  const box=$("timing-rows");box.innerHTML="";
  if(!studioLines.length){box.innerHTML='<p class="muted">Your timing rows will appear here.</p>';$("export-ttml").disabled=true;return}
  studioLines.forEach((line,i)=>{
    const row=document.createElement("div");row.className="timing-row";
    const text=document.createElement("div");text.className="line-text";text.textContent=`${i+1}. ${line.text}`;
    const input=document.createElement("input");input.className="time-input";input.value=stamp(line.start);input.setAttribute("aria-label",`Start time for line ${i+1}`);
    input.addEventListener("change",()=>{line.start=seconds(input.value)});
    const button=document.createElement("button");button.className="button";button.textContent="Stamp current time";
    button.addEventListener("click",()=>{line.start=studioAudio.currentTime||0;input.value=stamp(line.start)});
    row.append(text,input,button);box.append(row);
  });
  $("export-ttml").disabled=false;
}
$("export-ttml").addEventListener("click",()=>{
  if(!studioLines.length)return;
  const sorted=[...studioLines].sort((a,b)=>a.start-b.start);
  const body=sorted.map((line,i)=>`      <p begin="${stamp(line.start)}"${sorted[i+1]?` end="${stamp(sorted[i+1].start)}`:""}>${safeText(line.text)}</p>`).join("\n");
  const xml=`<?xml version="1.0" encoding="UTF-8"?>\n<tt xmlns="http://www.w3.org/ns/ttml" xml:lang="en"><head><metadata><title>LyricStage timed lyrics</title></metadata></head><body><div>\n${body}\n</div></body></tt>`;
  const blob=new Blob([xml],{type:"application/ttml+xml"}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="lyrics.ttml";a.click();URL.revokeObjectURL(url);
});