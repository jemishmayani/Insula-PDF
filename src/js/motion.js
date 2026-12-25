// Movement: the highlight that slides between buttons that sit side by side, and panels and sheets that glide in and out.
// Everything here stops when Animations is switched off in Settings (the noanim class).
export const moving = () => !document.documentElement.classList.contains('noanim');
const EASE = 'cubic-bezier(.25,.8,.25,1)', SEL = '#strip,.seg,.segc,#tabs,#props .g,#props .sws,.set nav,.ops,.css', last = new Map();
const rel = (b, c) => { const r = b.getBoundingClientRect(), q = c.getBoundingClientRect(); return { x: r.left - q.left + c.scrollLeft - c.clientLeft, y: r.top - q.top + c.scrollTop - c.clientTop, w: r.width, h: r.height }; };
function glide(root, id, still) {
  const l = [...root.querySelectorAll(SEL)]; if (root.matches(SEL)) l.unshift(root);
  l.forEach((c, i) => {
    const kids = [...c.children].filter(x => !x.classList.contains('gl')), key = `${id}/${i}/${c.className}/${c.id === 'tabs' ? '' : kids.length}`, a = kids.find(x => ['aria-pressed', 'aria-selected', 'aria-checked'].some(k => x.getAttribute(k) === 'true')); if (!a) { last.delete(key); return; }
    const to = rel(a, c); if (!to.w) return; const old = c.querySelector(':scope>.gl'), was = last.get(key); last.set(key, to); if (still || !was || !moving() || (Math.abs(was.x - to.x) < 2 && Math.abs(was.y - to.y) < 2)) return;
    const from = old ? rel(old, c) : was; old?.remove(); kids.forEach(k => k.classList.remove('glt', 'glr')); a.style.transition = 'none'; const s = getComputedStyle(a), ring = a.matches('.sw,.cs,.ops>*'), g = document.createElement('i'); g.className = 'gl';
    g.style.cssText = `left:${to.x}px;top:${to.y}px;width:${to.w}px;height:${to.h}px;border-radius:${s.borderRadius};${ring ? `box-shadow:${s.boxShadow}` : `background:${s.backgroundColor}`}`; a.classList.add(ring ? 'glr' : 'glt'); c.append(g);
    const same = Math.abs(from.w - to.w) < 2 && Math.abs(from.h - to.h) < 2, k = { transform: `translate(${from.x - to.x}px,${from.y - to.y}px)` }, n = { transform: 'none' }; if (!same) { k.width = from.w + 'px'; k.height = from.h + 'px'; n.width = to.w + 'px'; n.height = to.h + 'px'; }
    const m = g.animate([k, n], { duration: 230, easing: EASE }); m.onfinish = m.oncancel = () => { a.classList.remove('glt', 'glr'); g.remove(); void getComputedStyle(a).backgroundColor; a.style.transition = ''; };
  });
}
let n = 0; export function watch(root) { const id = root.id || 'd' + (++n), f = () => glide(root, id); new MutationObserver(l => { if (l.some(m => m.type === 'attributes' || [...m.addedNodes].some(x => x.nodeType === 1 && !x.classList.contains('gl')))) f(); }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected', 'aria-checked'] }); new ResizeObserver(() => glide(root, id, true)).observe(root); f(); }
for (const q of ['#strip', '#tabs', '#leftTabs', '#props']) watch(document.querySelector(q));
// Dialogs: the highlight works inside them, and a closed one stays just long enough to glide away.
const show = HTMLDialogElement.prototype.showModal, gone = Element.prototype.remove;
HTMLDialogElement.prototype.showModal = function () { show.call(this); this._shown = true; watch(this); };
HTMLDialogElement.prototype.remove = function () { if (this._shown && this.isConnected && moving() && CSS.supports('transition-behavior', 'allow-discrete')) { this.inert = true; setTimeout(() => gone.call(this), 260); } else gone.call(this); };
export const unfold = el => { if (!el || !moving()) return; const h = el.offsetHeight; el.style.overflow = 'hidden'; el.animate([{ height: 0, opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 220, easing: EASE }).onfinish = () => { el.style.overflow = ''; }; };
export const fold = async el => { if (!el || !moving()) return; el.style.overflow = 'hidden'; await el.animate([{ height: el.offsetHeight + 'px', opacity: 1 }, { height: 0, opacity: 0, paddingBottom: 0 }], { duration: 170, easing: EASE }).finished.catch(() => { }); };
export const turn = (el, from) => { if (el && moving()) el.animate([{ transform: `rotate(${from}deg)` }, {}], { duration: 220, easing: EASE }); };
