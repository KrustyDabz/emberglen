// Small WebSocket wrapper for Emberglen. Sends and receives JSON messages.

export class Net {
  constructor() {
    this.ws = null;
    this.handlers = {};
    this.connected = false;
    this.queue = [];
  }

  on(type, fn) {
    (this.handlers[type] ||= []).push(fn);
  }

  connect(url) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let ws;
      try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
      this.ws = ws;
      ws.onopen = () => {
        this.connected = true;
        settled = true;
        for (const m of this.queue.splice(0)) ws.send(JSON.stringify(m));
        resolve();
      };
      ws.onerror = () => {
        if (!settled) { settled = true; reject(new Error('Could not reach the server.')); }
      };
      ws.onclose = () => {
        this.connected = false;
        if (!settled) { settled = true; reject(new Error('Could not reach the server.')); }
        this.emit('_close', {});
      };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg && typeof msg.t === 'string') this.emit(msg.t, msg);
      };
    });
  }

  emit(type, msg) {
    for (const fn of this.handlers[type] || []) {
      try { fn(msg); } catch (e) { console.error('handler error', type, e); }
    }
    for (const fn of this.handlers['*'] || []) {
      try { fn(msg); } catch (e) { console.error('handler error', type, e); }
    }
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
    else if (this.ws && this.ws.readyState === 0) this.queue.push(obj);
  }

  close() {
    try { this.ws && this.ws.close(); } catch { /* ignore */ }
    this.connected = false;
  }
}
