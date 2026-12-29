const $ = (id) => document.getElementById(id);
const chat = $("chat"), tray = $("tray");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fast = new URLSearchParams(location.search).has("fast"); // 測試用：略過等待
const scored = QUESTIONS.filter((q) => !q.bonus).length;
const fmt = (n) => n.toLocaleString("en-US");
let skipWait = null;

const el = (tag, cls = "", html = "") => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.innerHTML = html.replace(/(\d) (?=[\u4e00-\u9fff])/g, "$1\u00a0"); // 內容皆來自 content.js，沒有讀者輸入
  return node;
};

const wait = (ms) => new Promise((done) => {
  if (calm || fast) return done();
  const timer = setTimeout(done, ms);
  skipWait = () => { clearTimeout(timer); done(); };
});

const avatar = (key) => `<img src="${PEOPLE[key].photo}" alt="" width="96" height="96">`;

const add = (node, align = "end") => {
  node.classList.add("pop");
  chat.append(node);
  const top = align === "start" ? node.offsetTop - chat.offsetTop - 8 : chat.scrollHeight;
  chat.scrollTo({ top, behavior: calm || fast ? "auto" : "smooth" });
  return node;
};

let members = Object.keys(PEOPLE).length + 1; // 家人加上讀者自己
const showMembers = () => { $("count").textContent = members; };
const note = (text) => el("div", "note", text);

const say = async (who, content, isClaim = false) => {
  if (content.system) {
    add(note(content.system));
    members += content.members || 0;
    showMembers();
    return wait(1000);
  }
  const shell = (inner, cls) => el("div", `msg ${cls}`, `${avatar(who)}<span class="who">${PEOPLE[who].name}</span>${inner}`);
  const dots = add(shell('<div class="bubble">•••</div>', "typing"));
  await wait(isClaim ? 900 : 600);
  dots.remove();
  const inner = content.card
    ? '<div class="elder" role="img" aria-label="長輩圖：新年快樂，平安健康就是福，認同請分享"><b><i>新</i><i>年</i><i>快</i><i>樂</i></b><span>平安健康就是福</span><small>認同請分享</small></div>'
    : content.voice
      ? `<div class="bubble voice" role="img" aria-label="語音訊息，長度 ${content.voice}"><i></i><i></i><i></i><i></i><i></i><i></i><span>${content.voice}</span></div>`
      : `<div class="bubble">${content.text || content}</div>`;
  const sent = add(shell(inner, isClaim ? "claim" : ""));
  if (content.recall) {
    await new Promise((done) => setTimeout(done, fast ? 0 : 1900)); // 一定要停留，讀者才看得到
    sent.replaceWith(note(content.recall));
  }
  await wait(450);
};

const setTray = (...nodes) => tray.replaceChildren(...nodes);
const toBottom = () => { chat.scrollTop = chat.scrollHeight; };
const button = (label, onClick, cls = "") => {
  const b = el("button", cls, label);
  b.type = "button";
  b.addEventListener("click", onClick, { once: true });
  return b;
};

const askPick = (q) => new Promise((done) => setTray(...q.options.map((o) => button(o, () => done(o)))));
const askGuess = (q) => new Promise((done) => {
  const box = el("div", "guess", `<input type="range" min="${q.min}" max="${q.max}" step="${q.step}" value="${q.start}" aria-label="猜一個數字，單位${q.unit}"><output></output>`);
  const [range, out] = box.children;
  const show = () => { out.textContent = `${fmt(+range.value)} ${q.unit}`; };
  range.addEventListener("input", show);
  show();
  setTray(box, button("就猜這個", () => done(+range.value), "go"));
  toBottom(); // 拉桿較高，避免遮住題目
});

const judge = (q, reply) => q.type === "pick" ? reply === q.answer : Math.abs(reply - q.answer) <= q.near;
// 字卡最上面那條：先告訴讀者對錯，再附上讀者的答案
const verdict = (q, reply) => {
  if (q.type === "pick") return [reply === q.answer ? "答對了" : "答錯了", `你選「${reply}」`];
  const gap = Math.abs(reply - q.answer), far = `${fmt(gap)} ${q.unit}`;
  const text = gap === 0 ? "猜中了" : gap <= q.near ? `很接近，只差 ${far}` : `差了 ${far}`;
  return [text, `你猜 ${fmt(reply)} ${q.unit}`];
};

const TOOLS = {
  powerbank: () => {
    const box = el("div", "tool", '<label for="mah">查你的行動電源</label><input id="mah" type="range" min="5000" max="40000" step="1000" value="20000"><output for="mah"></output><small>以常見的 3.7V 換算，請以產品標示的 Wh 為準。</small>');
    const range = box.querySelector("input"), out = box.querySelector("output");
    const show = () => {
      const wh = (range.value * 3.7) / 1000, ok = wh <= 100;
      out.innerHTML = `${fmt(+range.value)} 毫安，約 ${Math.round(wh)}Wh，<span class="${ok ? "" : "no"}">${ok ? "可以帶" : "不能帶"}</span>`;
    };
    range.addEventListener("input", show);
    show();
    return box;
  },
};

const link = ([label, url]) => `<a href="${url}" target="_blank" rel="noopener">${label}</a>`;
const reveal = (q, reply) => {
  const ok = judge(q, reply), [result, yours] = verdict(q, reply);
  const card = el("article", "reveal", `<p class="verdict ${ok ? "ok" : "miss"}"><b>${ok ? "○" : "✕"} ${result}</b><span>${yours}</span></p><p class="to">${q.to}，</p><p class="big">${q.big}</p><p class="truth">${q.truth.replaceAll("|", "<wbr>")}</p><p class="body">${q.body}</p>`);
  if (q.tool) card.append(TOOLS[q.tool]());
  // 原話與印章綁在一起，單獨截圖也看得出真假；猜數字題沒有傳言，不放
  if (q.type === "pick") card.append(el("div", "quote", `<p>${PEOPLE[q.who].name}說：「${q.claim}」</p><span class="stamp">${q.answer}${q.why ? `<small>${q.why}</small>` : ""}</span>`));
  card.append(el("p", "links", `${q.extra ? link(q.extra) : ""}${link([`來源：${q.source[0]}`, q.source[1]])}`));
  add(card, "start");
};

// 顯示讀者裝置的當下時間；同一分鐘內不重複。跨年那封在元旦前固定為午夜，元旦後改用當下時間
const NEW_YEAR = new Date(2027, 0, 1);
let lastTime = "";
const stampTime = (q) => {
  const now = new Date();
  const clock = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":");
  const text = q.midnight && now < NEW_YEAR ? "1月1日 00:00" : clock;
  const hide = q.follows || text === lastTime; // follows：緊接上一題，不另標時間
  add(el("div", hide ? "time gap" : "time", hide ? "" : text));
  lastTime = text;
};

const ask = async (q, index) => {
  setTray(el("span", "wait", "家人正在輸入，點對話可加快"));
  stampTime(q);
  for (const [who, text] of q.lead) await say(who, text);
  await say(q.who, q.claim, true);
  const reply = await (q.type === "pick" ? askPick(q) : askGuess(q));
  const ok = judge(q, reply);
  add(el("div", "me", q.type === "pick" ? reply : `我猜 ${fmt(reply)} ${q.unit}`));
  setTray();
  await wait(500);
  reveal(q, reply);
  $("track").style.width = `${((index + 1) / QUESTIONS.length) * 100}%`;
  const pick = await new Promise((done) => setTray(...q.replies.map((r, i) => button(r.text, () => done(i), "talk"))));
  add(el("div", "me", q.replies[pick].text));
  setTray(el("span", "wait", "家人正在輸入，點對話可加快"));
  await wait(400);
  for (const [who, text] of q.replies[pick].react) await say(who, text);
  await wait(1100); // 讓讀者看完回嗆再進下一題
  return { point: ok && !q.bonus ? 1 : 0, sass: pick };
};

// 舊瀏覽器或非 https 環境沒有剪貼簿 API 時的複製方式
const copyFallback = (text) => {
  const box = document.createElement("textarea");
  box.value = text;
  document.body.append(box);
  box.select();
  const ok = document.execCommand("copy");
  box.remove();
  return ok;
};
const copy = async (text) => {
  try { await navigator.clipboard.writeText(text); return true; } catch { return copyFallback(text); }
};

// 先開系統分享；不能分享就複製文字與網址；讀者自己取消則不動作
const share = async (text, b) => {
  const url = location.origin === "null" || location.protocol === "file:" ? "https://bonnews.net/new-rules-2027/" : location.origin + location.pathname;
  if (navigator.share) {
    try { await navigator.share({ text, url }); return; } catch (error) { if (error.name === "AbortError") return; }
  }
  b.textContent = await copy(`${text} ${url}`) ? "已複製，去貼上吧" : "無法複製，請直接截圖";
};

const titleOf = (score, sass) => {
  const tone = TITLES.find((row) => sass >= row.minSass);
  return score >= SHARP_SCORE ? tone.sharp : tone.loose;
};

const finish = async (score, sass) => {
  setTray(el("span", "wait", "家人正在輸入，點對話可加快"));
  for (const [who, content] of ENDING) await say(who, content);
  await wait(900);
  const [rank, line] = titleOf(score, sass);
  add(el("div", "result", `<p>家人封你為</p><b>${rank}</b><p>${line}</p><small>答對 ${score} 題，共 ${scored} 題</small>`));
  const s = el("button", "", "分享結果");
  s.type = "button";
  s.addEventListener("click", () => share(`我在家族群組是「${rank}」，元旦新制答對 ${score} 題。換你查證：`, s));
  const more = el("button", "go", "看完整新制");
  more.type = "button";
  more.addEventListener("click", () => $("all").scrollIntoView());
  setTray(s, more);
};

const renderBoard = () => {
  const row = ([name, old, now, date, note]) => `<li><strong>${name}</strong><span class="d">${date}</span><span class="v">${old ? `<s>${old}</s>` : ""}<b>${now}</b></span>${note ? `<small>${note}</small>` : ""}</li>`;
  $("board").innerHTML = BOARD.map((g) => `<div class="group"><h3>${g.title}</h3><p>${g.note}</p><ul>${g.rows.map(row).join("")}</ul></div>`).join("");
  const unique = [...new Map(QUESTIONS.map((q) => [q.source[1], q.source])).values()];
  $("sources").innerHTML = `資料來源：${unique.map(link).join("")}`;
};

const run = async () => {
  $("members").innerHTML = Object.keys(PEOPLE).map((k) => `<li title="${PEOPLE[k].name}">${avatar(k)}</li>`).join("");
  showMembers();
  renderBoard();
  chat.addEventListener("click", () => skipWait && skipWait());
  const results = [];
  for (const [i, q] of QUESTIONS.entries()) results.push(await ask(q, i));
  const total = (key) => results.reduce((sum, r) => sum + r[key], 0);
  await finish(total("point"), total("sass"));
};
run();
