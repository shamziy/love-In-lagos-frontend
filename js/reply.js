// Love in Lagos: reply to a particular message.  (build: reply-v3)
// Phone: swipe a message to the right and let go past the halfway mark.
// Laptop: swipe two fingers sideways on the trackpad over a message, or drag it with the mouse.
// The reply shows a small quote of the original. Tap the quote to jump back to it.
// Only RPL and SW are shared with app.js directly; everything else lives inside the function below.
let RPL = null;   // the message being replied to: { id, from_id, text }
const SW = { armed: false, on: false, kind: "", id: 0, pid: 0, x: 0, y: 0, dx: 0, hit: false, redraw: false, t: 0 };
(function () {
  const SW_GO = 60, TP_GO = 100;                 // how far (pixels) counts as "reply": finger/mouse, trackpad
  const TPW = { el: 0, acc: 0, dir: 0, last: 0, fired: false, timer: 0 };   // trackpad state
  const HAS_TOUCH = "ontouchstart" in window;    // phones use touch events (they work everywhere); the mouse uses pointer events
  let warned = false;

  function hapt(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} }
  function keyOf(id) { return String(id == null ? "" : id); }
  function bubble(id) {
    const key = keyOf(id);
    return [...document.querySelectorAll("#msgs .m[data-id]")].find(el => el.dataset.id === key) || null;
  }
  function findMessage(id) {
    const key = keyOf(id);
    return MSG.find(x => keyOf(x.id) === key) || null;
  }
  function pull(el, dx, go) {   // move the bubble with the swipe; it gets stiffer after the "reply" point
    const shown = dx > go ? go + (dx - go) * 0.25 : dx;
    el.style.transform = `translateX(${Math.min(shown, 84)}px)`;
    el.style.setProperty("--sw", Math.min(1, dx / go));
  }
  function release(el) { if (el) { el.classList.remove("swp"); el.style.transform = ""; el.style.removeProperty("--sw"); } }
  function bubbleAt(target) {
    const m = target && target.closest && target.closest("#msgs .m");
    if (!m || typeof CT === "undefined" || CT !== "msg") return null;
    if (!m.dataset.id) {   // the page is running an old app.js: say so instead of silently doing nothing
      if (!warned) { warned = true; toast("Swipe-to-reply needs the newest js/app.js on your website. Upload it, then refresh."); }
      return null;
    }
    return m;
  }

  function startReply(el) {
    // DOM data attributes are strings; PostgreSQL BIGINT IDs can be numbers or
    // strings depending on the API response. Compare normalized IDs consistently.
    const m = findMessage(el.dataset.id);
    if (!m) {
      toast("I couldn't identify that message. Refresh the chat and try again.");
      return;
    }
    RPL = { id: m.id, from_id: m.from_id, text: m.text };
    renderReplyBar();
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
    const i = $("#ci"); if (i) i.focus({ preventScroll: true });
  }
  function clearReply() { RPL = null; renderReplyBar(); }
  function renderReplyBar() {
    const b = $("#rbar"); if (!b) return;
    if (!RPL || !me) { b.classList.add("hid"); b.innerHTML = ""; return; }
    const who = keyOf(RPL.from_id) === keyOf(me.id) ? "yourself" : esc((UC[cur] || {}).name || "them");
    b.innerHTML = `<div class="rbt"><b>Replying to ${who}</b><span>${esc(String(RPL.text).slice(0, 120))}</span></div><button type="button" class="rbx" onclick="clearReply()" aria-label="Cancel reply">✕</button>`;
    b.classList.remove("hid");
  }
  function quoteHTML(x) {
    const original = x && (x.replyTo || x.reply_to);
    if (!original || original.id == null) return "";
    const who = keyOf(original.from_id) === keyOf(me.id) ? "You" : esc((UC[cur] || {}).name || "Them");
    return `<div class="rq" data-rid="${esc(keyOf(original.id))}" role="button" tabindex="0" aria-label="Jump to replied message"><b>${who}</b><span>${esc(original.text || "Original message")}</span></div>`;
  }
  function replyHint() {   // shown once per device, when a chat opens
    try { if (localStorage.getItem("lil_reply_hint")) return; localStorage.setItem("lil_reply_hint", "1"); } catch (e) {}
    toast(HAS_TOUCH ? "💡 Tip: swipe a message to the right to reply" : "💡 Tip: swipe a message sideways (trackpad) or drag it to reply");
  }

  // ---------- the swipe itself: same logic for a finger and for the mouse ----------
  function swStart(id, x, y, pid, kind) {
    if (SW.armed || SW.on) swAbort();   // leftovers from an earlier gesture that never finished
    SW.armed = true; SW.on = false; SW.kind = kind; SW.id = id; SW.pid = pid; SW.x = x; SW.y = y; SW.dx = 0; SW.hit = false; SW.t = Date.now();
  }
  function swMove(x, y, e) {
    if (!SW.armed) return;
    const el = bubble(SW.id); if (!el) return;   // looked up each time: the chat may have refreshed under your finger
    const dx = x - SW.x, dy = y - SW.y;
    SW.t = Date.now();
    if (!SW.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx) * 1.2) { SW.armed = false; return; }   // mostly up or down: that is just scrolling
      if (dx < -12) { SW.armed = false; return; }                                                   // to the left: not a reply
      if (dx > 10 && dx > Math.abs(dy)) { SW.on = true; el.classList.add("swp"); if (SW.kind === "pointer") { try { el.setPointerCapture(SW.pid); } catch (_) {} } }
      else return;
    }
    if (e && e.cancelable && SW.kind === "touch") e.preventDefault();   // (where the browser allows it) keep the page itself still
    SW.dx = Math.max(0, dx);
    pull(el, SW.dx, SW_GO);
    if (!SW.hit && SW.dx >= SW_GO) { SW.hit = true; hapt(12); }
    if (SW.hit && SW.dx < SW_GO) SW.hit = false;
  }
  function swEnd(cancelled) {
    const el = bubble(SW.id), go = SW.on && SW.dx >= SW_GO && !cancelled;
    release(el);
    SW.armed = false; SW.on = false; SW.hit = false;
    if (go && el) startReply(el);
    if (SW.redraw) { SW.redraw = false; drawThread(); }
  }
  function swAbort() {   // the gesture was interrupted (tab switched, call came in...): put everything back
    if (!SW.armed && !SW.on) return;
    release(bubble(SW.id)); SW.armed = false; SW.on = false; SW.hit = false;
    if (SW.redraw) { SW.redraw = false; drawThread(); }
  }

  // finger (touch events: supported by every phone browser and in-app browser)
  if (HAS_TOUCH) {
    document.addEventListener("touchstart", e => {
      if (e.touches.length !== 1) { swAbort(); return; }
      const t = e.touches[0], m = bubbleAt(e.target);
      if (!m) return;
      swStart(m.dataset.id, t.clientX, t.clientY, t.identifier, "touch");
    }, { passive: true });
    document.addEventListener("touchmove", e => {
      if (!SW.armed || SW.kind !== "touch") return;
      const t = [...e.changedTouches].find(x => x.identifier === SW.pid);
      if (t) swMove(t.clientX, t.clientY, e);
    }, { passive: true });
    document.addEventListener("touchend", e => { if (SW.armed && SW.kind === "touch") swEnd(false); });
    document.addEventListener("touchcancel", e => { if (SW.armed && SW.kind === "touch") swEnd(true); });
  }
  // mouse / pen (and touch, only on the rare browser that has no touch events)
  document.addEventListener("pointerdown", e => {
    if (e.pointerType === "touch" && HAS_TOUCH) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const m = bubbleAt(e.target); if (!m) return;
    swStart(m.dataset.id, e.clientX, e.clientY, e.pointerId, "pointer");
  }, { passive: true });
  document.addEventListener("pointermove", e => {
    if (!SW.armed || SW.kind !== "pointer" || e.pointerId !== SW.pid) return;
    swMove(e.clientX, e.clientY, e);
  });
  document.addEventListener("pointerup", e => { if (SW.kind === "pointer" && e.pointerId === SW.pid && (SW.armed || SW.on)) swEnd(false); });
  document.addEventListener("pointercancel", e => { if (SW.kind === "pointer" && e.pointerId === SW.pid && (SW.armed || SW.on)) swEnd(true); });
  addEventListener("blur", swAbort);
  document.addEventListener("visibilitychange", () => { if (document.hidden) swAbort(); });

  // ---------- two-finger swipe on a laptop trackpad ----------
  // Trackpads send "wheel" events. Cancelling the first sideways ones also stops Chrome and Safari from treating the swipe
  // as "go Back". The direction is accepted either way because laptops differ in their scroll-direction setting.
  function wheelEnd() { release(bubble(TPW.el)); TPW.el = 0; TPW.acc = 0; TPW.dir = 0; TPW.fired = false; }
  document.addEventListener("wheel", e => {
    if (e.ctrlKey) return;                                        // pinch-zoom
    if (SW.armed || SW.on) return;                                // a finger or the mouse is already doing the swipe
    const now = Date.now(), going = !!TPW.el && now - TPW.last < 350;
    // Once a swipe has started it keeps following the same message, even when the bubble slides away from under the pointer.
    const m = going ? bubble(TPW.el) : bubbleAt(e.target);
    if (!m) return;
    const k = e.deltaMode === 1 ? 16 : 1, dx = e.deltaX * k, dy = e.deltaY * k, id = m.dataset.id;
    if (!going && !(Math.abs(dx) > Math.abs(dy) * 1.5 && Math.abs(dx) >= 2)) return;   // mostly vertical: normal scrolling
    e.preventDefault();
    if (!going) { wheelEnd(); TPW.el = id; TPW.dir = Math.sign(dx) || 1; m.classList.add("swp"); }
    TPW.last = now;
    TPW.acc = Math.max(0, TPW.acc + TPW.dir * dx);
    pull(m, TPW.acc, TP_GO);
    if (!TPW.fired && TPW.acc >= TP_GO) { TPW.fired = true; hapt(12); startReply(m); }
    clearTimeout(TPW.timer); TPW.timer = setTimeout(wheelEnd, 260);
  }, { passive: false });

  // ---------- tap the quote to jump to the original ----------
  function jumpToOriginal(q) {
    const t = bubble(q.dataset.rid);
    if (!t) { toast("That original message is not currently loaded in this chat"); return; }
    t.scrollIntoView({ block: "center", behavior: "smooth" });
    t.classList.remove("flash"); void t.offsetWidth; t.classList.add("flash");
  }
  document.addEventListener("click", e => {
    const q = e.target.closest && e.target.closest("#msgs .rq");
    if (q) jumpToOriginal(q);
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const q = e.target.closest && e.target.closest("#msgs .rq");
    if (!q) return;
    e.preventDefault();
    jumpToOriginal(q);
  });

  window.LIL_REPLY = "reply-v3";
  window.startReply = startReply; window.clearReply = clearReply; window.renderReplyBar = renderReplyBar; window.quoteHTML = quoteHTML; window.replyHint = replyHint;
})();
