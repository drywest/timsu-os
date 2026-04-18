var express = require("express");
var path = require("path");
var WebSocket = require("ws");
var app = express();
var PORT = process.env.PORT || 4455;

app.use(express.static(path.join(__dirname, "public")));

// Proxy for Twitch emotes - bypasses DNS/CORS issues
app.get("/emote/twitch/:id", async function (req, res) {
  try {
    var url = "https://static-cdn.jtvnps.com/emoticons/v2/" + req.params.id + "/default/dark/3.0";
    var r = await fetch(url);
    if (!r.ok) return res.status(404).end();
    var buf = Buffer.from(await r.arrayBuffer());
    res.set("Content-Type", r.headers.get("content-type") || "image/png");
    res.set("Cache-Control", "public, max-age=604800");
    res.send(buf);
  } catch (e) { res.status(502).end(); }
});

// Proxy for any external emote image
app.get("/emote/ext", async function (req, res) {
  try {
    var url = req.query.u;
    if (!url) return res.status(400).end();
    var r = await fetch(url, { headers: { "User-Agent": "Overlay/1.0" } });
    if (!r.ok) return res.status(404).end();
    var buf = Buffer.from(await r.arrayBuffer());
    res.set("Content-Type", r.headers.get("content-type") || "image/png");
    res.set("Cache-Control", "public, max-age=604800");
    res.send(buf);
  } catch (e) { res.status(502).end(); }
});

var H = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  Cookie: "CONSENT=PENDING+999; GPS=1",
};

var GQL = "https://gql.twitch.tv/gql";
var CID = "kimne78kx3ncx6brgo4mv6wki5h1ko";

function fj(u) {
  return fetch(u, { headers: { "User-Agent": "Overlay/1.0" } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .catch(function () { return null; });
}

function fetchBadges(login) {
  var m = new Map();
  var q = [{ query: "{badges{id setID version imageURL(size:QUADRUPLE)}}" }];
  if (login) q.push({ query: '{user(login:"' + login + '"){broadcastBadges{id setID version imageURL(size:QUADRUPLE)}}}' });
  return fetch(GQL, { method: "POST", headers: { "Client-Id": CID, "Content-Type": "application/json" }, body: JSON.stringify(q) })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (d) {
        var gl = (d[0] && d[0].data && d[0].data.badges) || [];
        for (var i = 0; i < gl.length; i++) { var b = gl[i]; if (b.setID && b.version && b.imageURL) m.set(b.setID + "/" + b.version, b.imageURL); }
        var ch = (d[1] && d[1].data && d[1].data.user && d[1].data.user.broadcastBadges) || [];
        for (var i = 0; i < ch.length; i++) { var b = ch[i]; if (b.setID && b.version && b.imageURL) m.set(b.setID + "/" + b.version, b.imageURL); }
      }
      if (!m.size) {
        var S = "https://static-cdn.jtvnps.com/badges/v1";
        m.set("broadcaster/1", S + "/5527c58c-fb7d-422d-b71b-f309dcb85cc1/3");
        m.set("moderator/1", S + "/3267646d-33f0-4b17-b163-e62ace2336f2/3");
        m.set("vip/1", S + "/b817aba4-fad8-49e2-b88a-7cc831f4a44d/3");
        m.set("subscriber/0", S + "/5d9f2208-5dd8-11e7-8513-2ff4adfae661/3");
      }
      console.log("[badges] " + m.size);
      return m;
    })
    .catch(function () { return m; });
}

function resolveBadges(bt, bm) {
  if (!bt || !bm.size) return [];
  var u = [];
  var parts = bt.split(",");
  for (var i = 0; i < parts.length; i++) {
    var b = parts[i];
    var url = bm.get(b);
    if (url) { u.push(proxyUrl(url)); continue; }
    var n = b.split("/")[0];
    var fb = bm.get(n + "/1") || bm.get(n + "/0");
    if (fb) u.push(proxyUrl(fb));
  }
  return u;
}

function extractJSON(h) {
  var mk = ["var ytInitialData = ", 'window["ytInitialData"] = '];
  var s = -1;
  for (var i = 0; i < mk.length; i++) { s = h.indexOf(mk[i]); if (s !== -1) { s += mk[i].length; break; } }
  if (s === -1) return null;
  var d = 0;
  for (var i = s; i < h.length; i++) {
    if (h[i] === "{") d++;
    else if (h[i] === "}") { d--; if (d === 0) { try { return JSON.parse(h.slice(s, i + 1)); } catch (e) { return null; } } }
  }
  return null;
}
function extractKey(h, k) { var m = h.match(new RegExp('"' + k + '"\\s*:\\s*"([^"]+)"')); return m ? m[1] : null; }
function findCont(o) {
  if (!o || typeof o === "string") return null;
  if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) { var r = findCont(o[i]); if (r) return r; } return null; }
  if (o.continuation && typeof o.continuation === "string") return o.continuation;
  var keys = Object.keys(o); for (var i = 0; i < keys.length; i++) { var r = findCont(o[keys[i]]); if (r) return r; } return null;
}
function parseParts(runs) {
  var p = [];
  if (!runs) return p;
  for (var i = 0; i < runs.length; i++) {
    var r = runs[i];
    if (r.text) p.push({ type: "text", value: r.text });
    else if (r.emoji) {
      var thumbs = r.emoji.image && r.emoji.image.thumbnails;
      var img = (thumbs && thumbs[1] && thumbs[1].url) || (thumbs && thumbs[0] && thumbs[0].url);
      if (img) p.push({ type: "emoji", url: img, alt: (r.emoji.shortcuts && r.emoji.shortcuts[0]) || "" });
    }
  }
  return p;
}
function textOf(parts) { var t = ""; for (var i = 0; i < parts.length; i++) if (parts[i].type === "text") t += parts[i].value; return t; }
function parseYT(actions) {
  if (!actions) return { messages: [], pins: [] };
  var messages = [], pins = [];
  for (var a = 0; a < actions.length; a++) {
    var act = actions[a];
    var item = act.addChatItemAction && act.addChatItemAction.item && (act.addChatItemAction.item.liveChatTextMessageRenderer || act.addChatItemAction.item.liveChatPaidMessageRenderer);
    if (item) {
      var roles = [], badgeUrls = [];
      var badges = item.authorBadges || [];
      for (var b = 0; b < badges.length; b++) {
        var renderer = badges[b].liveChatAuthorBadgeRenderer;
        if (!renderer) continue;
        var it = renderer.icon && renderer.icon.iconType;
        if (it === "OWNER") roles.push("owner");
        if (it === "MODERATOR") roles.push("mod");
        if (it === "VERIFIED") roles.push("verified");
        var th = renderer.customThumbnail && renderer.customThumbnail.thumbnails;
        if (th && th.length) badgeUrls.push((th[th.length - 1] && th[th.length - 1].url) || th[0].url);
      }
      var author = (item.authorName && item.authorName.simpleText) || "Unknown";
      author = author.replace(/^@/, "");
      var scColor = null;
      if (item.bodyBackgroundColor) scColor = "#" + (item.bodyBackgroundColor >>> 0).toString(16).padStart(8, "0").slice(2);
      messages.push({ id: item.id || "" + Date.now() + Math.random(), platform: "youtube", author: author, parts: parseParts(item.message && item.message.runs), roles: roles, badgeUrls: badgeUrls, nameColor: null, superchatColor: scColor, superchatAmount: (item.purchaseAmountText && item.purchaseAmountText.simpleText) || null });
    }
    var banner = act.addBannerToLiveChatCommand && act.addBannerToLiveChatCommand.bannerRenderer && act.addBannerToLiveChatCommand.bannerRenderer.liveChatBannerRenderer;
    if (banner && banner.contents && banner.contents.liveChatTextMessageRenderer) {
      var p = banner.contents.liveChatTextMessageRenderer;
      pins.push({ author: ((p.authorName && p.authorName.simpleText) || "Unknown").replace(/^@/, ""), parts: parseParts(p.message && p.message.runs), nameColor: null, roles: ["owner"] });
    }
  }
  return { messages: messages, pins: pins };
}
function findAllChat(l) { try { return l.header.liveChatHeaderRenderer.viewSelector.sortFilterSubMenuRenderer.subMenuItems[1].continuation.reloadContinuationData.continuation; } catch (e) { return null; } }
function findLive(ch) {
  var urls = ["https://www.youtube.com/channel/" + ch + "/live", "https://www.youtube.com/@" + ch + "/live"];
  return Promise.all(urls.map(function (u) { return fetch(u, { headers: H, redirect: "follow" }).then(function (r) { return r.text(); }).catch(function () { return ""; }); }))
    .then(function (results) { for (var i = 0; i < results.length; i++) { var m = results[i].match(/watch\?v=([a-zA-Z0-9_-]{11})/); if (m) return m[1]; } throw new Error("No live stream found"); });
}
function initYT(v) {
  return fetch("https://www.youtube.com/live_chat?is_popout=1&v=" + v, { headers: H, redirect: "follow" }).then(function (r) { return r.text(); }).then(function (html) {
    var yt = extractJSON(html); if (!yt) throw new Error("No chat data");
    var lcr = yt.contents && yt.contents.liveChatRenderer; if (!lcr) throw new Error("No live chat");
    return { apiKey: extractKey(html, "INNERTUBE_API_KEY") || "AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8", cv: extractKey(html, "clientVersion") || "2.20250401.00.00", cont: findAllChat(lcr) || findCont(lcr.continuations), init: parseYT(lcr.actions || []).messages };
  });
}
function pollYT(s) {
  return fetch("https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?key=" + s.apiKey + "&prettyPrint=false", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": H["User-Agent"] }, body: JSON.stringify({ context: { client: { clientName: "WEB", clientVersion: s.cv } }, continuation: s.cont }) })
    .then(function (r) { return r.json(); }).then(function (d) { var lcc = d.continuationContents && d.continuationContents.liveChatContinuation; if (!lcc) throw new Error("YT ended"); s.cont = findCont(lcc.continuations) || s.cont; return parseYT(lcc.actions || []); });
}

function pTags(r) { var t = {}; if (!r) return t; var parts = r.split(";"); for (var i = 0; i < parts.length; i++) { var eq = parts[i].indexOf("="); if (eq !== -1) t[parts[i].slice(0, eq)] = parts[i].slice(eq + 1); } return t; }
function pRoles(b) { var r = []; if (!b) return r; var parts = b.split(","); for (var i = 0; i < parts.length; i++) { var n = parts[i].split("/")[0]; if (n === "broadcaster") r.push("owner"); else if (n === "moderator") r.push("mod"); else if (n === "vip") r.push("vip"); else if (n === "subscriber") r.push("sub"); } return r; }

function pTwEm(text, et) {
  if (!et || et === "") return [{ type: "text", value: text }];
  var reps = [];
  var blocks = et.split("/");
  for (var i = 0; i < blocks.length; i++) {
    var sep = blocks[i].indexOf(":");
    if (sep === -1) continue;
    var id = blocks[i].substring(0, sep);
    var positions = blocks[i].substring(sep + 1).split(",");
    for (var j = 0; j < positions.length; j++) {
      var dash = positions[j].indexOf("-");
      var start = parseInt(positions[j].substring(0, dash), 10);
      var end = parseInt(positions[j].substring(dash + 1), 10) + 1;
      reps.push({ start: start, end: end, id: id });
    }
  }
  reps.sort(function (a, b) { return a.start - b.start; });
  var out = [], last = 0;
  for (var i = 0; i < reps.length; i++) {
    if (reps[i].start > last) out.push({ type: "text", value: text.slice(last, reps[i].start) });
    var emoteUrl = "/emote/twitch/" + reps[i].id;
    out.push({ type: "emoji", url: emoteUrl, alt: text.slice(reps[i].start, reps[i].end) });
    last = reps[i].end;
  }
  if (last < text.length) out.push({ type: "text", value: text.slice(last) });
  return out;
}

function a3p(parts, map) {
  if (!map || !map.size) return parts;
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].type !== "text") { out.push(parts[i]); continue; }
    var words = parts[i].value.split(/(\s+)/);
    var buf = "";
    for (var j = 0; j < words.length; j++) {
      var url = map.get(words[j]);
      if (url) { if (buf) { out.push({ type: "text", value: buf }); buf = ""; } out.push({ type: "emoji", url: url, alt: words[j] }); }
      else buf += words[j];
    }
    if (buf) out.push({ type: "text", value: buf });
  }
  return out;
}

function proxyUrl(url) {
  return "/emote/ext?u=" + encodeURIComponent(url);
}

function f3p(ch, rid) {
  var map = new Map();
  return Promise.all([
    fj("https://api.betterttv.net/3/cached/emotes/global"),
    rid ? fj("https://api.betterttv.net/3/cached/users/twitch/" + rid) : null,
    fj("https://api.frankerfacez.com/v1/set/global"),
    fj("https://api.frankerfacez.com/v1/room/" + ch),
    fj("https://7tv.io/v3/emote-sets/global"),
    rid ? fj("https://7tv.io/v3/users/twitch/" + rid) : null,
  ]).then(function (r) {
    if (r[0]) for (var i = 0; i < r[0].length; i++) map.set(r[0][i].code, proxyUrl("https://cdn.betterttv.net/emote/" + r[0][i].id + "/3x"));
    if (r[1]) { var all = [].concat(r[1].channelEmotes || [], r[1].sharedEmotes || []); for (var i = 0; i < all.length; i++) map.set(all[i].code, proxyUrl("https://cdn.betterttv.net/emote/" + all[i].id + "/3x")); }
    function pf(sets) { if (!sets) return; var keys = Object.keys(sets); for (var i = 0; i < keys.length; i++) { var ems = sets[keys[i]].emoticons || []; for (var j = 0; j < ems.length; j++) { var u = (ems[j].urls && (ems[j].urls["4"] || ems[j].urls["2"] || ems[j].urls["1"])); if (u) { var full = u.indexOf("//") === 0 ? "https:" + u : u; map.set(ems[j].name, proxyUrl(full)); } } } }
    if (r[2]) pf(r[2].sets);
    if (r[3]) pf(r[3].sets);
    function p7(emotes) { if (!emotes) return; for (var i = 0; i < emotes.length; i++) { var e = emotes[i]; var host = e.data && e.data.host; if (!host || !host.url || !host.files || !host.files.length) continue; var f = null; for (var j = 0; j < host.files.length; j++) { if (host.files[j].name === "3x.webp") { f = host.files[j]; break; } } if (!f) for (var j = 0; j < host.files.length; j++) { if (host.files[j].name === "3x.gif") { f = host.files[j]; break; } } if (!f) f = host.files[host.files.length - 1]; if (f) map.set(e.name, proxyUrl("https:" + host.url + "/" + f.name)); } }
    if (r[4]) p7(r[4].emotes);
    if (r[5] && r[5].emote_set) p7(r[5].emote_set.emotes);
    console.log("[emotes] " + map.size);
    return map;
  });
}

function connectTw(channel, onMsg, onSt) {
  var ch = channel.toLowerCase().replace(/^#/, "");
  var dead = false, em = new Map(), bm = new Map(), loaded = false, ws;
  try { ws = new WebSocket("wss://irc-ws.chat.twitch.tv"); } catch (e) { return { close: function () {} }; }
  ws.on("open", function () { ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands"); ws.send("NICK justinfan" + Math.floor(Math.random() * 99999)); ws.send("JOIN #" + ch); onSt("Twitch: #" + ch); });
  ws.on("message", function (raw) {
    var lines = raw.toString().split("\r\n");
    for (var l = 0; l < lines.length; l++) {
      var line = lines[l]; if (!line) continue;
      if (line.indexOf("PING") !== -1) { ws.send("PONG :tmi.twitch.tv"); continue; }
      if (!loaded && line.indexOf("ROOMSTATE") !== -1) {
        var rm = line.match(/room-id=(\d+)/);
        if (rm) { loaded = true; Promise.all([fetchBadges(ch), f3p(ch, rm[1])]).then(function (r) { bm = r[0]; em = r[1]; console.log("[twitch] ready: " + bm.size + " badges, " + em.size + " emotes"); }); }
      }
      var m = line.match(/^@(.+?)\s+:(\S+?)!\S+\s+PRIVMSG\s+#\S+\s+:(.+)/);
      if (!m) continue;
      var tags = pTags(m[1]);
      var parts = pTwEm(m[3], tags.emotes);
      parts = a3p(parts, em);
      onMsg({ id: tags.id || "" + Date.now() + Math.random(), platform: "twitch", author: tags["display-name"] || m[2], parts: parts, roles: pRoles(tags.badges), badgeUrls: resolveBadges(tags.badges, bm), nameColor: tags.color || null, superchatColor: null, superchatAmount: null });
    }
  });
  ws.on("close", function () { if (!dead) setTimeout(function () { if (!dead) { var n = connectTw(channel, onMsg, onSt); cleanup.close = function () { dead = true; n.close(); }; } }, 3000); });
  ws.on("error", function () {});
  var cleanup = { close: function () { dead = true; try { ws.close(); } catch (e) {} } };
  return cleanup;
}

var recentMsgs = new Map();
function isDuplicate(author, text) {
  var key = author.toLowerCase() + ":" + text.toLowerCase().trim();
  var now = Date.now();
  if (recentMsgs.has(key) && now - recentMsgs.get(key) < 30000) return true;
  recentMsgs.set(key, now);
  if (recentMsgs.size > 500) { var iter = recentMsgs.entries(); for (var i = 0; i < 100; i++) { var entry = iter.next().value; if (entry) recentMsgs.delete(entry[0]); } }
  return false;
}

app.get("/api/chat/stream", async function (req, res) {
  var v = req.query.v, c = req.query.c, t = req.query.t;
  if (!v && !c && !t) return res.status(400).json({ error: "Need params" });
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "Access-Control-Allow-Origin": "*" });
  function send(d) { try { res.write("data: " + JSON.stringify(d) + "\n\n"); } catch (e) {} }
  var alive = true, tw = null;
  var hb = setInterval(function () { if (!alive) clearInterval(hb); else try { res.write(": hb\n\n"); } catch (e) {} }, 15000);
  req.on("close", function () { alive = false; clearInterval(hb); if (tw) tw.close(); });
  var tQ = [], tD = false;
  function drain() { if (!tQ.length) { tD = false; return; } tD = true; var msg = tQ.shift(); var txt = textOf(msg.parts); if (!isDuplicate(msg.author, txt)) send({ type: "msg", msg: msg }); setTimeout(drain, tQ.length > 10 ? 25 : tQ.length > 3 ? 50 : 90); }
  if (t) { tw = connectTw(t, function (msg) { if (!alive) return; tQ.push(msg); if (!tD) drain(); }, function (s) { if (alive) send({ type: "status", message: s }); }); }
  if (v || c) {
    try {
      if (!v) v = await findLive(c); send({ type: "status", message: "YouTube: " + v });
      var session = await initYT(v); send({ type: "init", messages: session.init });
      while (alive) { try { var result = await pollYT(session); for (var i = 0; i < result.pins.length; i++) send({ type: "pin", msg: result.pins[i] }); if (result.messages.length > 0) { var gap = Math.max(Math.floor(500 / result.messages.length), 10); for (var i = 0; i < result.messages.length; i++) { if (!alive) break; var msg = result.messages[i]; if (!isDuplicate(msg.author, textOf(msg.parts))) send({ type: "msg", msg: msg }); if (result.messages.length > 1) await new Promise(function (r) { setTimeout(r, gap); }); } await new Promise(function (r) { setTimeout(r, 100); }); } else await new Promise(function (r) { setTimeout(r, 400); }); } catch (err) { send({ type: "error", message: err.message }); await new Promise(function (r) { setTimeout(r, 8000); }); } }
    } catch (err) { send({ type: "error", message: err.message }); if (!t) res.end(); }
  }
});

app.listen(PORT, function () { console.log("Timsu on port " + PORT); });
