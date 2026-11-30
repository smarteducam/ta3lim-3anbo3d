import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp, increment, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js";
import { firebaseConfig, ADMIN_EMAILS } from "./firebase-config.js";

/* ---------- أدوات ---------- */
const $ = (id) => document.getElementById(id);
const ORD = ["الأولى","الثانية","الثالثة","الرابعة","الخامسة","السادسة","السابعة","الثامنة","التاسعة","العاشرة","الحادية عشرة","الثانية عشرة","الثالثة عشرة","الرابعة عشرة","الخامسة عشرة","السادسة عشرة","السابعة عشرة","الثامنة عشرة","التاسعة عشرة","العشرون","الحادية والعشرون","الثانية والعشرون","الثالثة والعشرون","الرابعة والعشرون","الخامسة والعشرون","السادسة والعشرون","السابعة والعشرون","الثامنة والعشرون","التاسعة والعشرون","الثلاثون"];
const ord = (n) => ORD[n - 1] || ("رقم " + n);
function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function fmtDate(ts) {
  try { const d = ts && ts.toDate ? ts.toDate() : null; if (!d) return "الآن";
    return d.toLocaleDateString("ar-MA-u-nu-latn", { day: "numeric", month: "long" }) + " · " + d.toLocaleTimeString("ar-MA-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
  } catch (e) { return ""; }
}
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2600); }
function setMsg(id, msg, kind) { const m = $(id); m.textContent = msg || ""; m.className = "form-msg" + (kind ? " " + kind : ""); }
function validUrl(u) { try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:"; } catch (e) { return false; } }
// زر حذف بخطوتين: الضغطة الأولى تطلب التأكيد
function confirmBtn(label, onConfirm) {
  const b = el("button", "btn danger sm", label); b.type = "button"; let armed = false, t;
  b.addEventListener("click", async () => {
    if (!armed) { armed = true; b.textContent = "تأكيد الحذف؟"; t = setTimeout(() => { armed = false; b.textContent = label; }, 4000); return; }
    clearTimeout(t); b.disabled = true;
    try { await onConfirm(); } catch (e) { console.error(e); toast("تعذّر الحذف. أعد المحاولة."); b.disabled = false; armed = false; b.textContent = label; }
  });
  return b;
}
const ICON_CLIP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.5l-8.5 8.5a6 6 0 0 1-8.5-8.5L12.5 4a4 4 0 0 1 5.7 5.7L9.7 18.2a2 2 0 0 1-2.8-2.8L15 7.3"/></svg>';

/* ---------- الشاشات ---------- */
function show(screen) { ["scrLoading", "scrLogin", "scrDenied", "scrApp"].forEach((s) => { $(s).hidden = s !== screen; }); document.querySelector("footer").hidden = screen === "scrLoading"; }

const notConfigured = !firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith("PASTE");
if (notConfigured) {
  show("scrLogin");
  $("btnLogin").disabled = true;
  $("loginErr").textContent = "المنصة قيد الإعداد: لم تُضف إعدادات Firebase بعد.";
  throw new Error("Firebase config missing");
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

let me = null, isAdmin = false, unsubs = [];
const state = { sessions: [], guides: [], threads: [], members: [], meetUrl: "https://meet.google.com/tew-mugg-bkp", guideCat: "all", forumF: "all", thread: null, threadUnsub: null };

$("btnLogin").addEventListener("click", async () => {
  $("loginErr").textContent = "";
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") { await signInWithRedirect(auth, provider); return; }
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
    if (e.code === "auth/unauthorized-domain") { $("loginErr").textContent = "هذا الرابط غير مضاف في إعدادات Firebase (Authorized domains)."; return; }
    console.error(e); $("loginErr").textContent = "تعذّر تسجيل الدخول. أعد المحاولة.";
  }
});
getRedirectResult(auth).catch((e) => { console.error(e); });
document.addEventListener("click", (e) => { const t = e.target.closest("[data-action=logout]"); if (t) { signOut(auth); } });

onAuthStateChanged(auth, async (user) => {
  unsubs.forEach((u) => u()); unsubs = [];
  if (state.threadUnsub) { state.threadUnsub(); state.threadUnsub = null; }
  if (!user) { me = null; show("scrLogin"); return; }
  const email = (user.email || "").toLowerCase();
  isAdmin = ADMIN_EMAILS.map((x) => x.toLowerCase()).includes(email);
  me = { uid: user.uid, email, name: user.displayName || email.split("@")[0] };
  if (!isAdmin) {
    let ok = false;
    try { const s = await getDoc(doc(db, "allowed", email)); ok = s.exists(); if (ok && s.data().name) me.name = s.data().name; } catch (e) { ok = false; }
    if (!ok) { $("deniedEmail").textContent = email; show("scrDenied"); return; }
  }
  $("whoName").textContent = me.name;
  $("tabAdmin").hidden = !isAdmin;
  show("scrApp");
  startData();
  route();
});

/* ---------- البيانات ---------- */
function startData() {
  unsubs.push(onSnapshot(query(collection(db, "sessions")), (s) => { state.sessions = s.docs.map((d) => ({ id: d.id, ...d.data() })); renderSessions(); if (isAdmin) renderAdminSessions(); }, err));
  unsubs.push(onSnapshot(query(collection(db, "guides"), orderBy("createdAt", "desc")), (s) => { state.guides = s.docs.map((d) => ({ id: d.id, ...d.data() })); renderGuides(); if (isAdmin) renderAdminGuides(); }, err));
  unsubs.push(onSnapshot(query(collection(db, "threads"), orderBy("lastAt", "desc")), (s) => { state.threads = s.docs.map((d) => ({ id: d.id, ...d.data() })); renderThreads(); if (isAdmin) renderAdminThreads(); }, err));
  unsubs.push(onSnapshot(doc(db, "config", "site"), (s) => { if (s.exists() && s.data().meetUrl) state.meetUrl = s.data().meetUrl; $("join").href = state.meetUrl; if (isAdmin) $("setMeet").value = state.meetUrl; }, err));
  if (isAdmin) unsubs.push(onSnapshot(query(collection(db, "allowed")), (s) => { state.members = s.docs.map((d) => ({ id: d.id, ...d.data() })); renderMembers(); }, err));
}
function err(e) { console.error(e); if (e.code === "permission-denied") toast("ليست لديك صلاحية الوصول إلى هذه البيانات."); }

/* ---------- التنقل ---------- */
function route() {
  if (!me) return;
  let h = (location.hash || "#home").slice(1);
  let tab = h, threadId = null;
  if (h.startsWith("t-")) { tab = "forum"; threadId = h.slice(2); }
  if (!["home", "guides", "forum", "admin"].includes(tab) || (tab === "admin" && !isAdmin)) tab = "home";
  document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  document.querySelectorAll(".view").forEach((v) => { v.hidden = v.id !== "view-" + tab; });
  openThread(threadId);
}
window.addEventListener("hashchange", route);

/* ---------- الحصص ---------- */
function orderedSessions() {
  const recs = state.sessions.filter((s) => s.kind !== "extra").sort((a, b) => (a.n || 0) - (b.n || 0));
  const extras = state.sessions.filter((s) => s.kind === "extra");
  const out = [];
  recs.forEach((s) => { out.push(s); extras.filter((x) => Number(x.after) === s.n).forEach((x) => out.push(x)); });
  extras.filter((x) => !recs.some((s) => s.n === Number(x.after))).forEach((x) => out.push(x));
  return { recs, out };
}
const PALETTE = ["#2563d9", "#0e8f7e", "#7046d0", "#d9482b", "#198a4a", "#c2367a"];
const ICON_PLAY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
const ICON_CAL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>';
const ICON_LOCK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
function iconLine(cls, icon, text) { const p = el("p", cls); p.innerHTML = icon; p.appendChild(el("span", null, text)); return p; }
function renderSessions() {
  const list = $("sessionsList"); list.textContent = "";
  const { recs, out } = orderedSessions();
  const last = recs.length ? recs[recs.length - 1].n : 0;
  out.forEach((s) => {
    const extra = s.kind === "extra", isNew = !extra && s.n === last;
    const card = el("article", "rec" + (extra ? " extra" : "") + (isNew ? " new" : ""));
    if (!extra) card.style.setProperty("--c", PALETTE[(s.n - 1) % PALETTE.length]);
    const head = el("div", "rec-head");
    const num = el("span", "rec-n", extra ? "+" : String(s.n).padStart(2, "0"));
    const lab = el("span", "rec-lab");
    lab.appendChild(el("small", null, extra ? "إضافة" : "الحصة"));
    lab.appendChild(el("b", ord(s.n).length > 7 && !extra ? "long" : null, extra ? "فيديو إضافي" : ord(s.n)));
    head.appendChild(num); head.appendChild(lab);
    if (isNew) head.appendChild(el("span", "rec-badge", "جديد"));
    const pi = el("span", "rec-pi"); pi.innerHTML = ICON_PLAY; head.appendChild(pi);
    card.appendChild(head);
    const body = el("div", "rec-body");
    const title = extra ? (s.title || "توضيح تكميلي") : (s.title || "تسجيل الحصة المباشرة");
    body.appendChild(el("h3", "rec-t", title));
    if (s.note) {
      const m = s.note.match(/^\s*تسجيل الحصة\s*[·:-]\s*(.+)$/);
      if (m) body.appendChild(iconLine("rec-date", ICON_CAL, m[1]));
      else body.appendChild(el("p", "rec-note", s.note));
    }
    card.appendChild(body);
    const acts = el("div", "rec-acts");
    if (s.url) { const a = el("a", "rec-watch"); a.href = s.url; a.target = "_blank"; a.rel = "noopener"; a.innerHTML = ICON_PLAY; a.appendChild(el("span", null, "مشاهدة التسجيل")); acts.appendChild(a); }
    (s.attachments || []).forEach((att) => { if (!att.url) return; const a = el("a", "att"); a.href = att.url; a.target = "_blank"; a.rel = "noopener"; a.innerHTML = ICON_CLIP; a.appendChild(document.createTextNode(att.title || "مرفق")); acts.appendChild(a); });
    if (acts.children.length) card.appendChild(acts);
    list.appendChild(card);
  });
  const nx = el("article", "rec locked");
  const h = el("div", "rec-head"); h.appendChild(el("span", "rec-n", String(last + 1).padStart(2, "0")));
  const l2 = el("span", "rec-lab"); l2.appendChild(el("small", null, "الحصة")); l2.appendChild(el("b", ord(last + 1).length > 7 ? "long" : null, ord(last + 1))); h.appendChild(l2);
  const lk = el("span", "rec-pi"); lk.innerHTML = ICON_LOCK; h.appendChild(lk); nx.appendChild(h);
  const b2 = el("div", "rec-body"); b2.appendChild(el("h3", "rec-t", "قريبًا")); b2.appendChild(el("p", "rec-note", "سيظهر تسجيلها هنا بعد الحصة المباشرة")); nx.appendChild(b2);
  list.appendChild(nx);
  $("count").textContent = recs.length ? (recs.length + " حصة منشورة") : "لم تُنشر أي حصة بعد";
}

/* ---------- الدلائل ---------- */
const TYPE_L = { pdf: "PDF", slides: "عرض", doc: "DOC", video: "فيديو", link: "رابط" };
function renderGuides() {
  const cats = [...new Set(state.guides.map((g) => g.category).filter(Boolean))];
  const f = $("guideFilters"); f.textContent = "";
  if (cats.length > 1) {
    ["all", ...cats].forEach((c) => { const b = el("button", "chip-f" + (state.guideCat === c ? " on" : ""), c === "all" ? "الكل" : c); b.type = "button"; b.onclick = () => { state.guideCat = c; renderGuides(); }; f.appendChild(b); });
  }
  const dl = $("gdCats"); dl.textContent = ""; cats.forEach((c) => { const o = el("option"); o.value = c; dl.appendChild(o); });
  const list = $("guidesList"); list.textContent = "";
  const items = state.guides.filter((g) => state.guideCat === "all" || g.category === state.guideCat);
  if (!items.length) { list.appendChild(el("div", "ses-empty", "لا توجد دلائل منشورة بعد. ستظهر هنا الأدلة والمراجع فور إضافتها.")); }
  items.forEach((g) => {
    const a = el("a", "gd"); a.href = g.url; a.target = "_blank"; a.rel = "noopener";
    a.appendChild(el("span", "gd-ic " + (g.type || "link"), TYPE_L[g.type] || "رابط"));
    const t = el("span"); t.style.minWidth = "0";
    t.appendChild(el("span", "gd-t", g.title)); if (g.desc) t.appendChild(el("span", "gd-d", g.desc)); if (g.category) t.appendChild(el("span", "gd-c", g.category));
    a.appendChild(t); list.appendChild(a);
  });
  $("guidesCount").textContent = state.guides.length ? ("عدد الدلائل: " + state.guides.length) : "";
}


/* ---------- مرفقات المنتدى (صور وملفات صغيرة تُحفظ في Firestore) ---------- */
const MAX_FILES = 3, MAX_RAW = 700 * 1024, MAX_DATA = 980000;
const fileCache = new Map();
function readAsDataURL(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); }); }
async function compressImage(file) {
  if (file.type === "image/gif" && file.size <= MAX_RAW) return { data: await readAsDataURL(file), type: file.type };
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let maxSide = 1800, q = 0.85;
    for (let k = 0; k < 8; k++) {
      const sc = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const d = c.toDataURL("image/jpeg", q);
      if (d.length <= MAX_DATA) return { data: d, type: "image/jpeg" };
      if (q > 0.6) q -= 0.1; else maxSide = Math.round(maxSide * 0.8);
    }
    throw new Error("too-big");
  } finally { URL.revokeObjectURL(url); }
}
async function prepFile(file) {
  const isImg = /^image\//.test(file.type);
  let name = file.name || ("لقطة-شاشة-" + Date.now() + ".jpg");
  if (isImg) { const r = await compressImage(file); if (r.type === "image/jpeg" && !/\.jpe?g$/i.test(name)) name = name.replace(/\.[^.]+$/, "") + ".jpg"; return { name, type: r.type, data: r.data, isImage: true }; }
  if (file.size > MAX_RAW) throw new Error("too-big");
  return { name, type: file.type || "application/octet-stream", data: await readAsDataURL(file), isImage: false };
}
function makePicker(pre, textareaId) {
  const input = $(pre + "Files"), prev = $(pre + "Prev"), msgId = pre + "Msg"; const items = [];
  function render() {
    prev.textContent = "";
    items.forEach((it, i) => {
      const c = el("div", "att-chip");
      if (it.isImage) { const im = el("img"); im.src = it.data; im.alt = ""; c.appendChild(im); } else c.appendChild(el("span", "att-ic", "📄"));
      c.appendChild(el("span", "att-n", it.name));
      const x = el("button", "att-x", "×"); x.type = "button"; x.title = "إزالة"; x.onclick = () => { items.splice(i, 1); render(); }; c.appendChild(x);
      prev.appendChild(c);
    });
  }
  async function add(files) {
    for (const f of files) {
      if (items.length >= MAX_FILES) { setMsg(msgId, "يمكن إرفاق " + MAX_FILES + " ملفات على الأكثر.", "err"); break; }
      try { items.push(await prepFile(f)); setMsg(msgId, ""); }
      catch (e) { setMsg(msgId, "الملف «" + (f.name || "صورة") + "» كبير جدًا. الحد الأقصى للملفات غير الصور 700 كيلوبايت.", "err"); }
    }
    render();
  }
  input.addEventListener("change", () => { add([...input.files]); input.value = ""; });
  $(textareaId).addEventListener("paste", (e) => {
    const fs = [...(e.clipboardData ? e.clipboardData.files : [])].filter((f) => /^image\//.test(f.type));
    if (fs.length) { e.preventDefault(); add(fs); }
  });
  return {
    async upload() {
      const out = [];
      for (const it of items) {
        const r = await addDoc(collection(db, "files"), { name: it.name, type: it.type, data: it.data, ownerUid: me.uid, createdAt: serverTimestamp() });
        fileCache.set(r.id, it.data); out.push({ id: r.id, name: it.name, type: it.type, isImage: it.isImage });
      }
      return out;
    },
    clear() { items.length = 0; render(); },
  };
}
async function fileData(id) {
  if (fileCache.has(id)) return fileCache.get(id);
  const s = await getDoc(doc(db, "files", id)); const d = s.exists() ? s.data().data : null; if (d) fileCache.set(id, d); return d;
}
function dataToBlobUrl(d) {
  const [h, b64] = d.split(","); const mime = (h.match(/data:([^;]+)/) || [])[1] || "application/octet-stream";
  const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([u8], { type: mime }));
}
function renderFiles(files) {
  const wrap = el("div", "att-list");
  (files || []).forEach((f) => {
    if (f.isImage) {
      const a = el("button", "att-img"); a.type = "button"; a.title = "فتح الصورة: " + f.name;
      const im = el("img"); im.alt = f.name; im.loading = "lazy"; a.appendChild(im);
      fileData(f.id).then((d) => { if (d) im.src = d; else a.replaceWith(el("span", "muted", "(صورة محذوفة)")); }).catch(() => {});
      a.onclick = async () => { const d = await fileData(f.id); if (d) window.open(dataToBlobUrl(d), "_blank", "noopener"); };
      wrap.appendChild(a);
    } else {
      const b = el("button", "att-file"); b.type = "button"; b.innerHTML = ICON_CLIP; b.appendChild(el("span", null, f.name));
      b.onclick = async () => { const d = await fileData(f.id); if (!d) { toast("الملف غير متوفر"); return; } const u = dataToBlobUrl(d); const a = document.createElement("a"); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); };
      wrap.appendChild(b);
    }
  });
  return wrap;
}
async function deleteFiles(files) { for (const f of files || []) { try { await deleteDoc(doc(db, "files", f.id)); } catch (e) { console.warn(e); } } }

/* ---------- المنتدى ---------- */
const askPicker = makePicker("ask", "askBody"), replyPicker = makePicker("reply", "replyBody");
$("btnAsk").onclick = () => { $("askForm").hidden = false; $("askTitle").focus(); };
$("askCancel").onclick = () => { $("askForm").hidden = true; setMsg("askMsg", ""); askPicker.clear(); };
$("askForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = $("askTitle").value.trim(), body = $("askBody").value.trim();
  if (!title || !body) { setMsg("askMsg", "اكتب عنوان السؤال وتفاصيله.", "err"); return; }
  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    setMsg("askMsg", "جارٍ النشر…");
    const files = await askPicker.upload();
    await addDoc(collection(db, "threads"), { title, body, files, authorUid: me.uid, authorName: me.name, authorEmail: me.email, createdAt: serverTimestamp(), lastAt: serverTimestamp(), replyCount: 0, answered: false });
    askPicker.clear(); $("askTitle").value = ""; $("askBody").value = ""; $("askForm").hidden = true; setMsg("askMsg", ""); toast("نُشر سؤالك في المنتدى");
  } catch (x) { console.error(x); setMsg("askMsg", "تعذّر نشر السؤال. أعد المحاولة.", "err"); }
  if (btn) btn.disabled = false;
});
document.querySelectorAll("#forumFilters .chip-f").forEach((b) => b.addEventListener("click", () => { state.forumF = b.dataset.f; document.querySelectorAll("#forumFilters .chip-f").forEach((x) => x.classList.toggle("on", x === b)); renderThreads(); }));

function threadRow(t, onClick) {
  const b = el("button", "th"); b.type = "button"; b.onclick = onClick;
  const m = el("span", "th-main");
  const tt = el("span", "th-t", t.title); tt.appendChild(el("span", "st " + (t.answered ? "ok" : "wait"), t.answered ? "تمت الإجابة" : "بانتظار الجواب"));
  m.appendChild(tt); m.appendChild(el("span", "th-m", (t.authorName || "متدرب") + " · " + fmtDate(t.createdAt)));
  b.appendChild(m);
  const r = el("span", "th-r"); r.appendChild(el("b", null, String(t.replyCount || 0))); r.appendChild(el("small", null, "جواب")); b.appendChild(r);
  return b;
}
function renderThreads() {
  const list = $("threads"); list.textContent = "";
  let items = state.threads;
  if (state.forumF === "open") items = items.filter((t) => !t.answered);
  if (state.forumF === "mine") items = items.filter((t) => t.authorUid === me.uid);
  if (!items.length) list.appendChild(el("div", "ses-empty", state.threads.length ? "لا توجد أسئلة في هذا التصنيف." : "لم يُطرح أي سؤال بعد. كن أول من يطرح سؤالًا!"));
  items.forEach((t) => list.appendChild(threadRow(t, () => { location.hash = "t-" + t.id; })));
  if (state.thread) renderThreadMain();
}
function openThread(id) {
  if (state.threadUnsub) { state.threadUnsub(); state.threadUnsub = null; }
  state.thread = id;
  $("forumList").hidden = !!id; $("threadView").hidden = !id;
  if (!id) return;
  renderThreadMain();
  state.threadUnsub = onSnapshot(query(collection(db, "threads", id, "replies"), orderBy("createdAt", "asc")), (s) => renderReplies(s.docs.map((d) => ({ id: d.id, ...d.data() }))), err);
  window.scrollTo(0, 0);
}
$("threadBack").onclick = () => { location.hash = "forum"; };
function renderThreadMain() {
  const box = $("threadMain"); box.textContent = "";
  const t = state.threads.find((x) => x.id === state.thread);
  if (!t) { box.appendChild(el("p", "muted", "هذا السؤال غير موجود أو تم حذفه.")); $("replyForm").hidden = true; return; }
  $("replyForm").hidden = false;
  const h = el("h2", null, t.title); box.appendChild(h);
  const meta = el("div", "meta-l"); meta.appendChild(el("span", null, (t.authorName || "متدرب") + " · " + fmtDate(t.createdAt)));
  meta.appendChild(el("span", "st " + (t.answered ? "ok" : "wait"), t.answered ? "تمت الإجابة" : "بانتظار الجواب"));
  if (isAdmin || (t.authorUid === me.uid && !(t.replyCount > 0))) { const d = confirmBtn("حذف السؤال", () => deleteThread(t.id)); d.classList.add("del"); meta.appendChild(d); }
  box.appendChild(meta);
  box.appendChild(el("p", "body", t.body));
  if (t.files && t.files.length) box.appendChild(renderFiles(t.files));
}
function renderReplies(items) {
  const list = $("replies"); list.textContent = "";
  $("repliesH").textContent = items.length ? ("الأجوبة (" + items.length + ")") : "لا توجد أجوبة بعد";
  items.forEach((r) => {
    const c = el("div", "reply" + (r.isAdmin ? " admin" : ""));
    const meta = el("div", "meta-l");
    const who = el("b", null, r.authorName || "متدرب"); meta.appendChild(who);
    if (r.isAdmin) meta.appendChild(el("span", "badge-a", "المكوّن"));
    meta.appendChild(el("span", null, fmtDate(r.createdAt)));
    if (isAdmin || r.authorUid === me.uid) { const d = confirmBtn("حذف", () => deleteReply(state.thread, r.id, r.files)); d.classList.add("del"); meta.appendChild(d); }
    c.appendChild(meta); c.appendChild(el("p", "body", r.body)); if (r.files && r.files.length) c.appendChild(renderFiles(r.files)); list.appendChild(c);
  });
}
$("replyForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = $("replyBody").value.trim(); if (!body || !state.thread) return;
  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    setMsg("replyMsg", "جارٍ الإرسال…");
    const files = await replyPicker.upload();
    await addDoc(collection(db, "threads", state.thread, "replies"), { body, files, authorUid: me.uid, authorName: isAdmin ? "إدارة الدورة" : me.name, authorEmail: me.email, isAdmin, createdAt: serverTimestamp() });
    const upd = { replyCount: increment(1), lastAt: serverTimestamp() }; if (isAdmin) upd.answered = true;
    await updateDoc(doc(db, "threads", state.thread), upd);
    $("replyBody").value = ""; replyPicker.clear(); setMsg("replyMsg", "");
  } catch (x) { console.error(x); setMsg("replyMsg", "تعذّر إرسال الجواب. أعد المحاولة.", "err"); }
  if (btn) btn.disabled = false;
});
async function deleteThread(id) {
  const rs = await getDocs(collection(db, "threads", id, "replies"));
  const t = state.threads.find((x) => x.id === id);
  await deleteFiles([...(t && t.files || []), ...rs.docs.flatMap((d) => d.data().files || [])]);
  const b = writeBatch(db); rs.forEach((d) => b.delete(d.ref)); b.delete(doc(db, "threads", id)); await b.commit();
  toast("تم حذف السؤال"); if (state.thread === id) location.hash = isAdmin && location.hash.startsWith("#admin") ? "admin" : "forum";
}
async function deleteReply(tid, rid, files) {
  await deleteFiles(files);
  await deleteDoc(doc(db, "threads", tid, "replies", rid));
  try { await updateDoc(doc(db, "threads", tid), { replyCount: increment(-1) }); } catch (e) { }
  toast("تم حذف الجواب");
}

/* ---------- لوحة التحكم ---------- */
document.querySelectorAll(".subtabs .chip-f").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".subtabs .chip-f").forEach((x) => x.classList.toggle("on", x === b));
  document.querySelectorAll("#view-admin .sub").forEach((s) => { s.hidden = s.id !== "sub-" + b.dataset.sub; });
}));

// الحصص
function attRow(t, u) {
  const r = el("div", "att-row");
  const a = el("input"); a.placeholder = "اسم المرفق"; a.dataset.k = "title"; a.value = t || ""; a.maxLength = 80;
  const b = el("input", "ltr"); b.type = "url"; b.placeholder = "https://drive.google.com/…"; b.dataset.k = "url"; b.value = u || "";
  const x = el("button", "btn ghost sm", "حذف"); x.type = "button"; x.onclick = () => r.remove();
  r.append(a, b, x); return r;
}
$("btnAddAtt").onclick = () => $("attRows").appendChild(attRow());
$("sesKind").onchange = () => { $("sesNLabel").textContent = $("sesKind").value === "extra" ? "يظهر بعد الحصة رقم" : "رقم الحصة"; };
function resetSesForm() {
  $("sesId").value = ""; $("sesKind").value = "rec"; $("sesKind").onchange();
  const recs = state.sessions.filter((s) => s.kind !== "extra"); $("sesN").value = recs.length ? Math.max(...recs.map((s) => s.n || 0)) + 1 : 1;
  ["sesTitle", "sesNote", "sesUrl"].forEach((i) => { $(i).value = ""; }); $("attRows").textContent = "";
  $("sesFormTitle").textContent = "إضافة حصة"; $("sesReset").hidden = true; setMsg("sesMsg", "");
}
$("sesReset").onclick = resetSesForm;
function editSession(s) {
  $("sesId").value = s.id; $("sesKind").value = s.kind === "extra" ? "extra" : "rec"; $("sesKind").onchange();
  $("sesN").value = s.kind === "extra" ? (s.after || "") : (s.n || ""); $("sesTitle").value = s.title || ""; $("sesNote").value = s.note || ""; $("sesUrl").value = s.url || "";
  $("attRows").textContent = ""; (s.attachments || []).forEach((a) => $("attRows").appendChild(attRow(a.title, a.url)));
  $("sesFormTitle").textContent = s.kind === "extra" ? "تعديل التوضيح التكميلي" : ("تعديل الحصة " + ord(s.n)); $("sesReset").hidden = false; setMsg("sesMsg", "");
  $("sesForm").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("sesForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const kind = $("sesKind").value, n = parseInt($("sesN").value, 10), url = $("sesUrl").value.trim();
  if (!(n >= 1)) { setMsg("sesMsg", "أدخل رقمًا صحيحًا للحصة.", "err"); return; }
  if (url && !validUrl(url)) { setMsg("sesMsg", "رابط التسجيل غير صالح.", "err"); return; }
  const attachments = [];
  for (const r of $("attRows").children) { const t = r.querySelector("[data-k=title]").value.trim(), u = r.querySelector("[data-k=url]").value.trim(); if (!u && !t) continue; if (!validUrl(u)) { setMsg("sesMsg", "رابط المرفق «" + (t || "بدون اسم") + "» غير صالح.", "err"); return; } attachments.push({ title: t || "مرفق", url: u }); }
  const id = $("sesId").value;
  if (kind === "rec" && state.sessions.some((s) => s.kind !== "extra" && s.n === n && s.id !== id)) { setMsg("sesMsg", "توجد حصة بنفس الرقم. عدّلها بدل إضافة حصة جديدة.", "err"); return; }
  const data = { kind, title: $("sesTitle").value.trim(), note: $("sesNote").value.trim(), url, attachments, updatedAt: serverTimestamp() };
  if (kind === "extra") { data.after = n; data.n = null; } else { data.n = n; data.after = null; }
  try {
    if (id) await setDoc(doc(db, "sessions", id), data, { merge: true });
    else await addDoc(collection(db, "sessions"), { ...data, createdAt: serverTimestamp() });
    toast(id ? "تم تعديل الحصة" : "تمت إضافة الحصة"); resetSesForm();
  } catch (x) { console.error(x); setMsg("sesMsg", "تعذّر الحفظ. تأكد من صلاحيات المدير وأعد المحاولة.", "err"); }
});
function renderAdminSessions() {
  $("seedBox").hidden = state.sessions.length > 0;
  if (!$("sesId").value && !$("sesTitle").value && !$("sesUrl").value && !$("attRows").children.length) resetSesForm();
  const list = $("adminSessions"); list.textContent = "";
  orderedSessions().out.forEach((s) => {
    const r = el("div", "ar"); const m = el("div", "ar-main");
    m.appendChild(el("span", "ar-t", s.kind === "extra" ? ("+ " + (s.title || "توضيح تكميلي") + " (بعد الحصة " + s.after + ")") : ("الحصة " + s.n + (s.title ? " · " + s.title : ""))));
    m.appendChild(el("span", "ar-s", (s.note || "") + ((s.attachments || []).length ? " · مرفقات: " + s.attachments.length : "") + (s.url ? "" : " · بدون تسجيل")));
    const acts = el("div", "ar-acts"); const ed = el("button", "btn ghost sm", "تعديل"); ed.type = "button"; ed.onclick = () => editSession(s);
    acts.append(ed, confirmBtn("حذف", async () => { await deleteDoc(doc(db, "sessions", s.id)); toast("تم حذف الحصة"); }));
    r.append(m, acts); list.appendChild(r);
  });
}

// الدلائل
function resetGdForm() { ["gdId", "gdTitle", "gdDesc", "gdCat", "gdUrl"].forEach((i) => { $(i).value = ""; }); $("gdType").value = "pdf"; $("gdFormTitle").textContent = "إضافة دليل"; $("gdReset").hidden = true; setMsg("gdMsg", ""); }
$("gdReset").onclick = resetGdForm;
$("gdForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = $("gdUrl").value.trim(); if (!validUrl(url)) { setMsg("gdMsg", "رابط الملف غير صالح.", "err"); return; }
  const data = { title: $("gdTitle").value.trim(), desc: $("gdDesc").value.trim(), category: $("gdCat").value.trim(), type: $("gdType").value, url, updatedAt: serverTimestamp() };
  if (!data.title) { setMsg("gdMsg", "أدخل عنوان الدليل.", "err"); return; }
  const id = $("gdId").value;
  try { if (id) await setDoc(doc(db, "guides", id), data, { merge: true }); else await addDoc(collection(db, "guides"), { ...data, createdAt: serverTimestamp() }); toast(id ? "تم تعديل الدليل" : "تمت إضافة الدليل"); resetGdForm(); }
  catch (x) { console.error(x); setMsg("gdMsg", "تعذّر الحفظ. أعد المحاولة.", "err"); }
});
function renderAdminGuides() {
  const list = $("adminGuides"); list.textContent = "";
  if (!state.guides.length) list.appendChild(el("p", "muted", "لم تُضف أي دلائل بعد."));
  state.guides.forEach((g) => {
    const r = el("div", "ar"); const m = el("div", "ar-main"); m.appendChild(el("span", "ar-t", g.title)); m.appendChild(el("span", "ar-s", [TYPE_L[g.type], g.category, g.desc].filter(Boolean).join(" · ")));
    const acts = el("div", "ar-acts"); const ed = el("button", "btn ghost sm", "تعديل"); ed.type = "button";
    ed.onclick = () => { $("gdId").value = g.id; $("gdTitle").value = g.title || ""; $("gdDesc").value = g.desc || ""; $("gdCat").value = g.category || ""; $("gdType").value = g.type || "link"; $("gdUrl").value = g.url || ""; $("gdFormTitle").textContent = "تعديل الدليل"; $("gdReset").hidden = false; $("gdForm").scrollIntoView({ behavior: "smooth" }); };
    acts.append(ed, confirmBtn("حذف", async () => { await deleteDoc(doc(db, "guides", g.id)); toast("تم حذف الدليل"); }));
    r.append(m, acts); list.appendChild(r);
  });
}

// أسئلة المنتدى
function renderAdminThreads() {
  const open = state.threads.filter((t) => !t.answered).length;
  $("openCount").hidden = !open; $("openCount").textContent = open;
  const list = $("adminThreads"); list.textContent = "";
  if (!state.threads.length) list.appendChild(el("p", "muted", "لا توجد أسئلة بعد."));
  [...state.threads].sort((a, b) => (a.answered === b.answered ? 0 : a.answered ? 1 : -1)).forEach((t) => {
    const r = el("div", "ar"); const m = el("div", "ar-main");
    const tt = el("span", "ar-t", t.title); tt.appendChild(el("span", "st " + (t.answered ? "ok" : "wait"), t.answered ? "تمت الإجابة" : "بانتظار الجواب")); m.appendChild(tt);
    m.appendChild(el("span", "ar-s", (t.authorName || "") + " · " + fmtDate(t.createdAt) + " · أجوبة: " + (t.replyCount || 0)));
    const acts = el("div", "ar-acts"); const o = el("button", "btn sm", t.answered ? "فتح" : "إجابة"); o.type = "button"; o.onclick = () => { location.hash = "t-" + t.id; };
    acts.append(o, confirmBtn("حذف", () => deleteThread(t.id))); r.append(m, acts); list.appendChild(r);
  });
}

// المتدربون
$("memForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("memEmail").value.trim().toLowerCase(), name = $("memName").value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setMsg("memMsg", "البريد الإلكتروني غير صالح.", "err"); return; }
  try { await setDoc(doc(db, "allowed", email), { name, addedAt: serverTimestamp() }); $("memEmail").value = ""; $("memName").value = ""; setMsg("memMsg", "تمت إضافة " + name + ". يمكنه الآن الدخول بحساب Google: " + email, "ok"); }
  catch (x) { console.error(x); setMsg("memMsg", "تعذّرت الإضافة. أعد المحاولة.", "err"); }
});
function renderMembers() {
  const list = $("adminMembers"); list.textContent = "";
  list.appendChild(el("p", "muted", "عدد المتدربين: " + state.members.length));
  state.members.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar")).forEach((m) => {
    const r = el("div", "ar"); const mm = el("div", "ar-main"); mm.appendChild(el("span", "ar-t", m.name || "—")); const s = el("span", "ar-s ltr", m.id); mm.appendChild(s);
    const acts = el("div", "ar-acts"); acts.appendChild(confirmBtn("حذف", async () => { await deleteDoc(doc(db, "allowed", m.id)); toast("تم حذف المتدرب"); }));
    r.append(mm, acts); list.appendChild(r);
  });
}

// الإعدادات
$("setForm").addEventListener("submit", async (e) => {
  e.preventDefault(); const u = $("setMeet").value.trim(); if (!validUrl(u)) { setMsg("setMsg", "الرابط غير صالح.", "err"); return; }
  try { await setDoc(doc(db, "config", "site"), { meetUrl: u }, { merge: true }); setMsg("setMsg", "تم الحفظ.", "ok"); } catch (x) { console.error(x); setMsg("setMsg", "تعذّر الحفظ.", "err"); }
});

// استيراد البيانات الحالية
const SEED_SESSIONS = [
  { n: 1, url: "https://drive.google.com/file/d/1sU6LqDebND1JqfZMI3TO2YIRZYdlhclr/view?usp=sharing", title: "تاريخ التعليم عن بعد", note: "تسجيل الحصة · 21 أكتوبر 2026" },
  { n: 2, url: "https://drive.google.com/file/d/1AQhKUk6usrGfQKcgxQfSi2-CQ7wCOH2J/view?usp=sharing", title: "عناصر نجاح التعليم عن بعد", note: "تسجيل الحصة · 24 أكتوبر 2026" },
  { n: 3, url: "https://drive.google.com/file/d/1xQWcQJCC25iOfBp-KIhq62mxEqPUi7P5/view?usp=sharing", title: "احتراف Google Meet", note: "تسجيل الحصة · 28 أكتوبر 2026" },
  { n: 4, url: "https://drive.google.com/file/d/1AWNTva2np-2MivmQHhJpTeE2pN3iQZ0v/view?usp=sharing", title: "", note: "تسجيل الحصة · 31 أكتوبر 2026" },
  { n: 5, url: "https://drive.google.com/file/d/1bkJwLzZ1DaSDzq1Nypng07QJA-U0fmb7/view?usp=sharing", title: "", note: "تسجيل الحصة · 4 نونبر 2026" },
  { n: 6, url: "https://drive.google.com/file/d/1Sy9huZ06EbbgXr0L3lRd4OwSxk3DYMLg/view?usp=sharing", title: "", note: "تسجيل الحصة · 7 نونبر 2026" },
  { n: 7, url: "https://drive.google.com/file/d/1tbYagoOG10gLuMDeCYu05_W6r--4VuVS/view?usp=sharing", title: "", note: "تسجيل الحصة · 11 نونبر 2026" },
  { n: 8, url: "https://drive.google.com/file/d/19-RFZnfMlyf8Sl7VBPB-moT-QN7Ucc2w/view?usp=sharing", title: "", note: "تسجيل الحصة · 18 نونبر 2026" },
  { n: 9, url: "https://drive.google.com/file/d/1sa9AYroqg-qiGO-m1a_q9WGMI-k7VOq9/view?usp=sharing", title: "", note: "تسجيل الحصة · 21 نونبر 2026" },
  { n: 10, url: "https://drive.google.com/file/d/1yLjjRf3EDc7Ewisl4fq-Q8l3CxTNvlGs/view?usp=sharing", title: "", note: "تسجيل الحصة · 25 نونبر 2026" },
  { n: 11, url: "https://drive.google.com/file/d/1yZlaQynLVEbVsGFC2t-seg0T-QZEKNfK/view?usp=sharing", title: "", note: "تسجيل الحصة · 29 نونبر 2026" }
];
const SEED_EXTRA = { after: 5, url: "https://drive.google.com/file/d/1lpwZLHBhQF6LDtkuCbJpEuTNwJ72h0EH/view?usp=sharing", title: "توضيح تكميلي", note: "كيفية مغادرة فصل على Google Classroom" };
const SEED_MEMBERS = [
  ["assmabensadik55@gmail.com", "أسماء بن الصديق"], ["assmaalaoui79@gmail.com", "أسماء بن الصديق"],
  ["sihamseha1@gmail.com", "سهام"], ["laila.bouchari123@gmail.com", "ليلى بوشاري"], ["abdollahouchikh.sociaux@gmail.com", "abdollahouchikh.sociaux"]
];
$("btnSeed").onclick = async () => {
  const btn = $("btnSeed"); btn.disabled = true; setMsg("seedMsg", "جارٍ الاستيراد…");
  try {
    const b = writeBatch(db);
    SEED_SESSIONS.forEach((s) => b.set(doc(collection(db, "sessions")), { kind: "rec", n: s.n, after: null, title: s.title, note: s.note, url: s.url, attachments: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    b.set(doc(collection(db, "sessions")), { kind: "extra", n: null, after: SEED_EXTRA.after, title: SEED_EXTRA.title, note: SEED_EXTRA.note, url: SEED_EXTRA.url, attachments: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    SEED_MEMBERS.forEach(([e, n]) => b.set(doc(db, "allowed", e), { name: n, addedAt: serverTimestamp() }));
    b.set(doc(db, "config", "site"), { meetUrl: "https://meet.google.com/tew-mugg-bkp" }, { merge: true });
    await b.commit(); setMsg("seedMsg", "تم استيراد 11 حصة وتوضيح تكميلي و5 حسابات متدربين.", "ok");
  } catch (x) { console.error(x); setMsg("seedMsg", "تعذّر الاستيراد: تأكد من نشر قواعد Firestore.", "err"); btn.disabled = false; }
};

/* ---------- عدّاد الحصة المباشرة (الأربعاء والسبت 20:30 بتوقيت المغرب) ---------- */
(function () {
  const DAYS = [3, 6], START = 20 * 60 + 30, EARLY = 15, DURATION = 150, M = 60000, D = 86400000;
  const DAYNAME = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  function casaNow() {
    try { const p = {}; new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
      return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second); }
    catch (e) { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()); }
  }
  function nextStart(t) { const d0 = Math.floor(t / D) * D; for (let k = 0; k < 9; k++) { const st = d0 + k * D + START * M; if (DAYS.includes(new Date(st).getUTCDay()) && st + DURATION * M > t) return st; } return null; }
  const box = $("live"), tag = $("liveTag"), cd = $("cd"), title = $("liveTitle"), join = $("join"), slots = box.querySelectorAll(".slot");
  join.href = state.meetUrl;
  function tick() {
    const t = casaNow(), st = nextStart(t); if (st == null) return;
    const dow = new Date(st).getUTCDay(), live = t >= st - EARLY * M, started = t >= st;
    box.classList.toggle("on", live);
    slots.forEach((s) => s.classList.toggle("next", +s.dataset.day === dow));
    if (live) { tag.textContent = started ? "مباشر الآن" : "تبدأ الحصة بعد لحظات"; title.textContent = started ? "الحصة جارية الآن، التحق بها" : "ادخل الآن وجرّب الصوت والكاميرا"; join.textContent = started ? "انضم إلى الحصة الآن ←" : "الدخول إلى قاعة الحصة ←"; }
    else { tag.textContent = "الحصة القادمة: " + DAYNAME[dow] + " 20:30 · بعد"; title.textContent = "الحصص المباشرة"; join.textContent = "حضور الحصة المباشرة ←"; }
    const left = Math.max(0, st - t), dd = Math.floor(left / D); let hh = Math.floor(left % D / 3600000), mm = Math.ceil(left % 3600000 / M);
    if (mm === 60) { hh++; mm = 0; }
    const parts = []; if (dd) parts.push(dd === 1 ? "يوم" : dd === 2 ? "يومين" : dd + " أيام"); if (hh || dd) parts.push(hh + " س"); parts.push(mm + " د");
    cd.textContent = started ? "" : (live ? mm + " د" : parts.join(" و "));
  }
  tick(); setInterval(tick, 20000);
})();
