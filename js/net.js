// One small interface over three transports. Every pilot publishes one object with their whole state; everyone else
// reads the latest copy.
//   claude  the claude.ai page room (when the game runs as an artifact)
//   relay   the relay in server.mjs (when that server serves the page)
//   p2p     direct links between browsers, for a plain website with no server of its own. Trystero (MIT) introduces
//           the browsers to each other through public relays; after that the game's data goes straight from one
//           browser to the other, so pilots racing together can see each other's network addresses.
// The page tries the relay first and falls back to direct links if there is none. ?net=p2p or ?net=relay forces one.
const P2P_LIB = 'https://cdn.jsdelivr.net/npm/trystero@0.21.8/+esm', P2P_APP = 'slingshot-space-racer-g7k2q9', P2P_MAX = 15, P2P_RATE = 60;
// Public relays that carried an introduction between two browsers when tested one by one (25 Dec 2026). One working
// relay is enough. If pilots stop finding each other, test again (half of the library's own list was dead that day).
const P2P_RELAYS = ['wss://nostr.mom', 'wss://relay.binaryrobot.com', 'wss://relay.nostr.net', 'wss://relay.mostro.network', 'wss://offchain.pub', 'wss://relay.primal.net', 'wss://nos.lol'];
export class Net {
  constructor() { this.id = 'me'; this.peers = new Map(); this.state = 'solo'; this.grid = ''; this.room = null; this.onid = () => {}; this.onpeers = () => {}; }
  async start(grid) {
    this.grid = grid;
    try { if (window.claude?.use) { this.api = await window.claude.use('room'); if (this.api) return this.claudeJoin(); } } catch { /* fall through to the relay */ }
    if (window.claude?.use || !location.protocol.startsWith('http')) return;
    const want = new URLSearchParams(location.search).get('net'); this.fallback = want !== 'relay';
    if (want === 'p2p') this.p2p(); else this.relay();
  }
  setId(id) { if (id && id !== this.id) { const old = this.id; this.id = id; this.onid(old, id); } }
  put(id, pr) { this.peers.set(id, { pr, at: performance.now() }); }
  async claudeJoin() {
    const g = this.grid; let r;
    try { r = await this.api.join('grid-' + g); } catch { if (g !== 'open') { this.state = 'solo'; this.onpeers(); return; } r = this.api; }
    if (g !== this.grid) { r.leave?.(); return; }
    this.room = r; const last = new Map();
    this.off = [r.onPeers(({ peers }) => {
      const seen = new Set();
      for (const p of peers) {
        if (p.sameTab) { this.setId(p.peer); continue; }
        if (p.kind !== 'viewer') continue; seen.add(p.peer);
        if (last.get(p.peer) !== p.presence) { last.set(p.peer, p.presence); this.put(p.peer, p.presence); }
      }
      for (const id of [...this.peers.keys()]) if (!seen.has(id)) { this.peers.delete(id); last.delete(id); }
      this.onpeers();
    }), r.onConnection((ok) => { this.state = ok ? 'live' : 'solo'; this.onpeers(); })];
    if (this.last) r.presence(this.last).catch(() => {});
  }
  relay() {
    this.kind = 'relay'; const g = this.grid, ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?grid=${encodeURIComponent(g)}`); this.ws = ws; this.tries = (this.tries || 0) + 1;
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'hi') { this.hadRelay = true; this.tries = 0; this.state = 'live'; this.setId(m.id); if (this.last) this.send(this.last); }
      if (m.t === 'p') this.put(m.id, m.d); if (m.t === 'bye') this.peers.delete(m.id); if (m.t !== 'p' || !this.peers.has(m.id)) this.onpeers();
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      if (!this.hadRelay && this.fallback) { this.ws = null; return this.p2p(); } // this site has no relay: link the browsers directly
      this.state = 'solo'; this.peers.clear(); this.onpeers(); if (this.tries < 6) setTimeout(() => this.ws === ws && this.relay(), 1500 * this.tries);
    };
  }
  async p2p() {
    this.kind = 'p2p'; const g = this.grid;
    try { this.lib ||= await import(P2P_LIB); } catch { this.state = 'solo'; this.onpeers(); return; }
    if (g !== this.grid || this.kind !== 'p2p' || this.p2pRoom) return; // the grid changed while the library was loading
    const { joinRoom, selfId } = this.lib; this.setId(selfId);
    // a private grid's code is also its password: without it the introductions cannot be read
    const room = (this.p2pRoom = joinRoom(g === 'open' ? { appId: P2P_APP, relayUrls: P2P_RELAYS } : { appId: P2P_APP, relayUrls: P2P_RELAYS, password: g }, 'grid-' + g)), [send, get] = room.makeAction('p'), mine = () => this.p2pRoom === room, seen = new Map(); this.links = 0;
    this.p2pSend = (o, to) => { try { Promise.resolve(send(o, to)).catch(() => {}); } catch { /* a link that is closing */ } };
    room.onPeerJoin((id) => { if (!mine()) return; this.links++; if (this.last) this.p2pSend(this.last, id); }); // a newcomer gets everyone's state at once
    room.onPeerLeave((id) => { seen.delete(id); if (!mine()) return; this.links = Math.max(0, this.links - 1); if (this.peers.delete(id)) this.onpeers(); });
    // A browser that vanishes (closed lid, lost network) may not say goodbye for a long time, so a pilot who has been
    // silent for four seconds is dropped; they come back with their next message. (Pilots send at least once a second.)
    const sweep = setInterval(() => { if (!mine()) return clearInterval(sweep); const t = performance.now(); let gone = false; for (const [id, q] of this.peers) if (t - q.at > 4000) { this.peers.delete(id); gone = true; } if (gone) this.onpeers(); }, 1000);
    get((d, id) => { // what a peer sends is untrusted: one plain object, at most P2P_RATE a second, from at most P2P_MAX peers
      if (!mine() || !d || typeof d !== 'object' || Array.isArray(d)) return;
      const now = performance.now(), c = seen.get(id) || { t: now, n: 0 }; if (now - c.t > 1000) { c.t = now; c.n = 0; } seen.set(id, c); if (++c.n > P2P_RATE) return;
      const fresh = !this.peers.has(id); if (fresh && this.peers.size >= P2P_MAX) return; this.put(id, d); if (fresh) this.onpeers();
    });
    this.state = 'live'; this.onpeers();
  }
  switch(grid) {
    this.peers.clear(); this.grid = grid; this.off?.forEach((f) => f()); this.off = null;
    if (this.api) { if (this.room && this.room !== this.api) this.room.leave().catch(() => {}); this.room = null; this.claudeJoin(); }
    else if (this.kind === 'p2p') { try { this.p2pRoom?.leave(); } catch { /* already gone */ } this.p2pRoom = null; this.p2pSend = null; this.p2p(); }
    else if (this.ws) { const w = this.ws; this.ws = null; w.close(); this.relay(); }
    this.onpeers();
  }
  send(o) { this.last = o; if (this.room) this.room.presence(o).catch(() => {}); else if (this.kind === 'p2p') { if (this.p2pSend && this.links > 0) this.p2pSend(o); } else if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
}
