const data = /*DATA*/ null;
const el = (id) => document.getElementById(id),
  cash = (v) => "$" + Math.round(v / 100).toLocaleString("en-AU");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const CHOICES = { "Look closer": "look", "Ask for documents": "docs", "Likely explained": "fine" },
  colour = (c) => "var(--" + (CHOICES[c] || "muted") + ");--t:" + (CHOICES[c] === "look" ? "#fff" : "#1a0a14"),
  MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
const KINDS = {
  salary: "Salary",
  pension: "Pension",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  card_purchase: "Card purchase",
  cash_deposit: "Cash deposit",
  cash_withdrawal: "Cash withdrawal",
};
const TOOLS = {
  read_alert: "Read the alert",
  read_profile: "Read the profile",
  usual_months: "Check the usual months",
  list_transactions: "List transactions",
  follow_money: "Follow the money",
  compare_with_similar: "Compare with similar customers",
  submit_note: "Hand in the note",
};
const when = (t) => new Date(t.slice(0, 10) + "T00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" }),
  credit = (k) => ["salary", "pension", "transfer_in", "cash_deposit"].includes(k);
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches,
  state = { choice: "", check: "", type: "", order: "model", open: null, mine: {} },
  byId = (id) => data.cases.find((c) => c.id === id);
const checksOf = (c) => {
  const s = c.steps.find((s) => s.tool === "read_alert" && s.output && s.output.alerts);
  return s ? s.output.alerts.map((a) => a.check) : [];
};
const suggestion = (c) => (c.note ? c.note.recommendation : "No note");
/* The real risk model, small enough to run here. Each push is how far one measure moves the score. */
const MODEL = data.model.measures,
  pushes = (x) => MODEL.map((m, i) => ((x[i] - m.mean) / m.scale) * m.weight),
  total = (x) => data.model.intercept + pushes(x).reduce((a, b) => a + b, 0),
  score = (z) => 100 / (1 + Math.exp(-z));
data.cases.forEach((c) => {
  c.push = pushes(c.facts);
  c.z = total(c.facts);
});
const rank = (c, z) => 1 + data.cases.filter((o) => o !== c && o.z > z).length;
const CHECKS = ["Split cash deposits", "Money passed straight on", "Quiet account wakes up", "Income far above profile"],
  SHADE = {
    "Split cash deposits": "look",
    "Money passed straight on": "docs",
    "Quiet account wakes up": "fine",
    "Income far above profile": "deep",
  },
  TYPES = ["Employee", "Student", "Sole trader", "Retiree"];
/* The more specific alert names the case. High income is the most general sign. */
const mainCheck = (c) => checksOf(c).find((x) => x !== CHECKS[3]) || CHECKS[3];
const tip = el("tip");
function hover(node, html) {
  const at = (x, y) => {
    tip.innerHTML = html;
    tip.style.opacity = 1;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, x + 14)) + "px";
    tip.style.top = Math.max(8, y - tip.offsetHeight - 12) + "px";
  };
  node.addEventListener("pointermove", (e) => at(e.clientX, e.clientY));
  node.addEventListener("pointerleave", () => (tip.style.opacity = 0));
  node.addEventListener("focus", () => {
    const r = node.getBoundingClientRect();
    at(r.left + r.width / 2, r.top);
  });
  node.addEventListener("blur", () => (tip.style.opacity = 0));
}
const choices = (on, mine) =>
  Object.keys(CHOICES)
    .map(
      (c) =>
        "<button data-" +
        on +
        '="' +
        c +
        '" style="--c:' +
        colour(c) +
        '" aria-pressed="' +
        (mine === c) +
        '">' +
        c +
        "</button>",
    )
    .join("");

el("lead").textContent = data.cases.length + " alerts · " + data.customers + " fictional customers · No real bank data";
el("badge").textContent = data.live
  ? "Case notes written by " + data.reviewer
  : "Practice run: fixed rules stand in for the AI model";
el("modelimit").textContent = data.live
  ? "The case notes were written by " +
    data.reviewer +
    " through the Anthropic API and passed the fact checker. A person must still decide."
  : "The case notes on this page come from practice mode. Fixed rules choose the tools and write the note, so the project works offline and at no cost. The rules were written with the planted patterns in mind, so matching the answers proves nothing about judgement. Live mode runs the same steps with a Claude model.";

/* The opening question uses one real case. */
(function () {
  const c = byId("C259") || data.cases[0],
    t = [...c.txns].sort((a, b) => b[2] - a[2]),
    i = t.find((x) => credit(x[1])),
    o = t.find((x) => !credit(x[1])),
    k = 124 / i[2],
    W = 320;
  el("tryq").textContent =
    "The money leaves " + (when(i[0]) === when(o[0]) ? "the same day" : "the next day") + ". What would you do?";
  el("trychart").innerHTML =
    '<svg viewBox="0 0 ' +
    W +
    ' 290" aria-hidden="true"><path d="M0 145H' +
    W +
    '" stroke="#5f587f"/><rect x="66" y="' +
    (145 - i[2] * k) +
    '" width="88" height="' +
    i[2] * k +
    '" rx="5" fill="var(--in)"/><rect class="down" x="166" y="145" width="88" height="' +
    o[2] * k +
    '" rx="5" fill="var(--out)" style="animation-delay:.5s"/><text x="110" y="88" text-anchor="middle" style="font-size:17px;font-weight:700;fill:#1a0a14">' +
    cash(i[2]) +
    '</text><text x="210" y="211" text-anchor="middle" style="font-size:17px;font-weight:700;fill:#fff">' +
    cash(o[2]) +
    '</text><text class="big" x="164" y="40" style="font-size:14px">In, ' +
    when(i[0]) +
    '</text><text class="big" x="156" y="262" text-anchor="end" style="font-size:14px">Out, ' +
    when(o[0]) +
    "</text></svg>";
  el("trychoose").innerHTML = choices("try");
  el("trychoose")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          state.mine[c.id] = b.dataset.try;
          reset();
          draw();
          show(c.id, true);
        }),
    );
})();

const known = data.planted.filter((p) => !p.known_gap),
  sum = (k) => known.reduce((a, p) => a + p[k], 0),
  first = (n) => Math.round(+data.ranking.find((r) => r.method.startsWith(n)).first_10_needing_review * 10) / 10,
  weak = data.hidden.filter((h) => h.right_when_hidden / h.customers < 0.5).length;
function kpis(list) {
  el("kpis").innerHTML = [
    ["Cases shown", list.length + " of " + data.cases.length, "None closed by the agent", "room"],
    [
      "Flagged amount",
      "$" + (list.reduce((a, c) => a + c.largest, 0) / 1e8).toFixed(2) + "M",
      "Largest alert per customer",
      "amounts",
    ],
    ["Planted errors caught", sum("caught") + " of " + sum("planted"), known.length + " kinds of error", "fooled"],
    ["Useful in first 10", first("Points") + " → " + first("Logistic"), "Points to model, unseen data", "order1"],
    ["Weak on new stories", weak + " of " + data.hidden.length, "Model under half right", "stories"],
  ]
    .map(
      ([k, x, i, to]) => '<a class="panel kpi" href="#' + to + '"><b>' + x + "</b><small>" + k + "</small><i>" + i + "</i></a>",
    )
    .join("");
}

(function () {
  const box = (id, label, first, opts) =>
      '<label class="slice">' +
      label +
      '<select id="' +
      id +
      '">' +
      (first ? '<option value="">' + first + "</option>" : "") +
      opts.map((o) => '<option value="' + o[0] + '">' + o[1] + "</option>").join("") +
      "</select></label>",
    same = (a) => a.map((x) => [x, x]);
  el("bar").innerHTML =
    box("choice", "Suggestion", "All", same(Object.keys(CHOICES))) +
    box("check", "Alert", "All", same(CHECKS)) +
    box("type", "Customer type", "All", same(TYPES)) +
    box("order", "Case order", "", [
      ["model", "Risk model"],
      ["points", "Points from the first project"],
    ]) +
    '<button id="reset">Reset</button>';
  ["choice", "check", "type", "order"].forEach(
    (k) =>
      (el(k).onchange = (e) => {
        state[k] = e.target.value;
        draw();
      }),
  );
  el("reset").onclick = () => {
    reset();
    draw();
  };
})();
function reset() {
  Object.assign(state, { choice: "", check: "", type: "", order: "model" });
}
/* Each chart ignores its own filter, so you can still see the options you did not pick. */
const pick = (skip) =>
  data.cases
    .filter(
      (c) =>
        (skip === "choice" || !state.choice || suggestion(c) === state.choice) &&
        (skip === "check" || !state.check || checksOf(c).includes(state.check)) &&
        (skip === "type" || !state.type || c.type === state.type),
    )
    .sort((a, b) => a[state.order] - b[state.order]);
const toggle = (k, v) => {
  state[k] = state[k] === v ? "" : v;
  draw();
};

const openCase = (c) => {
  if (!pick().includes(c)) {
    reset();
    draw();
  }
  show(c.id, true);
};
const button = (node, label, fn) => {
  node.setAttribute("tabindex", "0");
  node.setAttribute("role", "button");
  node.setAttribute("aria-label", label);
  node.addEventListener("click", fn);
  node.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  });
};
let linked = null;
function link(id) {
  if (id === linked) return;
  linked = id;
  document.querySelectorAll(".lit").forEach((x) => x.classList.remove("lit"));
  if (id) document.querySelectorAll('[data-c="' + id + '"],[data-who~="' + id + '"]').forEach((x) => x.classList.add("lit"));
}
document.addEventListener("pointerover", (e) => {
  const g = e.target.closest && e.target.closest("[data-c]");
  link(g ? g.dataset.c : null);
});

const MAIN = {
  "Split cash deposits": "Split cash",
  "Money passed straight on": "Passed straight on",
  "Quiet account wakes up": "Quiet account",
  "Income far above profile": "High income",
};
/* One strand for each customer. The last step moves when you decide. */
function flow(list) {
  const W = Math.max(320, Math.min(560, el("flow").clientWidth)),
    H = 450,
    X = W < 430 ? 110 : 118,
    Z = W < 430 ? W - 78 : W - 94,
    Y = Math.round((X + Z) / 2),
    top = 30,
    gaps = [20, 30, 26],
    cols = [
      { x: X, keys: CHECKS, of: mainCheck, name: (k) => MAIN[k], filter: null },
      { x: Y, keys: Object.keys(CHOICES), of: suggestion, name: (k) => k, filter: "choice" },
      {
        x: Z,
        keys: ["Waiting for you", ...Object.keys(CHOICES)],
        of: (c) => state.mine[c.id] || "Waiting for you",
        name: (k) => k,
      },
    ],
    n = Math.max(1, list.length),
    w = Math.min(9.5, (H - top - 10 - 90) / n);
  const order = [...list].sort(
      (a, b) =>
        cols[0].keys.indexOf(mainCheck(a)) - cols[0].keys.indexOf(mainCheck(b)) ||
        cols[1].keys.indexOf(suggestion(a)) - cols[1].keys.indexOf(suggestion(b)) ||
        b.largest - a.largest,
    ),
    pos = {};
  let s =
      '<svg viewBox="0 0 ' +
      W +
      " " +
      H +
      '" role="group" aria-label="Customers from alert to suggestion to your decision"><text x="' +
      X +
      '" y="12" text-anchor="end" style="font-size:12px">Main alert</text><text x="' +
      Y +
      '" y="12" text-anchor="middle" style="font-size:12px">Agent suggests</text><text x="' +
      Z +
      '" y="12" style="font-size:12px">You decide</text>',
    nodes = "";
  cols.forEach((col, q) => {
    const gap = gaps[q],
      g = col.keys.map((k) => ({ k, m: order.filter((c) => col.of(c) === k) })).filter((g) => g.m.length),
      total = g.reduce((a, x) => a + x.m.length * w, 0) + gap * (g.length - 1);
    let y = top + (H - top - total) / 2;
    g.forEach((x) => {
      const h = x.m.length * w;
      if (q) x.m.sort((a, b) => pos[a.id][q - 1] - pos[b.id][q - 1]);
      x.m.forEach((c, i) => {
        (pos[c.id] = pos[c.id] || [])[q] = y + (i + 0.5) * w;
      });
      const words = col.name(x.k).split(" "),
        two =
          words.length > 2 || col.name(x.k).length > 13
            ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")]
            : [col.name(x.k)],
        tx = q === 0 ? col.x - 14 : col.x + 12,
        cy = y + h / 2;
      nodes +=
        '<g class="node" data-q="' +
        q +
        '" data-k="' +
        x.k +
        '"><rect x="' +
        (col.x - 3) +
        '" y="' +
        y.toFixed(1) +
        '" width="6" height="' +
        h.toFixed(1) +
        '" rx="2" fill="#fff"/>' +
        (q === 1
          ? ""
          : two
              .map(
                (l, i) =>
                  '<text x="' +
                  tx +
                  '" y="' +
                  (cy + 4 + (i - (two.length - 1) / 2) * 15 - (q === 0 ? 6 : 6)).toFixed(1) +
                  '" text-anchor="' +
                  (q === 0 ? "end" : "start") +
                  '" style="font-size:13px;font-weight:600;fill:#fff">' +
                  l +
                  "</text>",
              )
              .join("") +
            '<text x="' +
            tx +
            '" y="' +
            (cy + 4 + ((two.length + 1) / 2) * 15 - 6).toFixed(1) +
            '" text-anchor="' +
            (q === 0 ? "end" : "start") +
            '" style="font-size:12.5px">' +
            x.m.length +
            "</text>") +
        "</g>";
      if (q === 1)
        nodes +=
          '<g class="node" data-q="1" data-k="' +
          x.k +
          '"><text x="' +
          col.x +
          '" y="' +
          (y - 9).toFixed(1) +
          '" text-anchor="middle" style="font-size:13px;font-weight:600;fill:#fff;paint-order:stroke;stroke:#141427;stroke-width:5px;stroke-linejoin:round">' +
          x.k +
          " · " +
          x.m.length +
          "</text></g>";
      y += h + gap;
    });
  });
  order.forEach((c) => {
    const [a, b, d] = pos[c.id],
      m = (X + Y) / 2,
      e = (Y + Z) / 2;
    s +=
      '<path class="strand" data-c="' +
      c.id +
      '" d="M' +
      X +
      " " +
      a.toFixed(1) +
      "C" +
      m +
      " " +
      a.toFixed(1) +
      " " +
      m +
      " " +
      b.toFixed(1) +
      " " +
      Y +
      " " +
      b.toFixed(1) +
      "C" +
      e +
      " " +
      b.toFixed(1) +
      " " +
      e +
      " " +
      d.toFixed(1) +
      " " +
      Z +
      " " +
      d.toFixed(1) +
      '" stroke="var(--' +
      (CHOICES[suggestion(c)] || "muted") +
      ')" stroke-width="' +
      Math.max(1.5, w - 1.4).toFixed(1) +
      '"/>';
  });
  const box = el("flow"),
    before = {};
  box.querySelectorAll(".strand").forEach((p) => (before[p.dataset.c] = p.getAttribute("d")));
  box.innerHTML = s + nodes + "</svg>";
  box.querySelectorAll(".strand").forEach((p) => {
    const c = byId(p.dataset.c),
      d = p.getAttribute("d"),
      old = before[c.id];
    if (old && old !== d && !calm)
      p.animate([{ d: 'path("' + old + '")' }, { d: 'path("' + d + '")' }], {
        duration: 800,
        easing: "cubic-bezier(.3,.7,.2,1)",
      });
    p.classList.toggle("on", c.id === state.open);
    hover(
      p,
      "<b>" +
        c.id +
        " · " +
        cash(c.largest) +
        "</b>" +
        mainCheck(c) +
        " → " +
        suggestion(c) +
        (state.mine[c.id] ? "<br>You chose: " + state.mine[c.id] : ""),
    );
    p.addEventListener("click", () => show(c.id, true));
  });
  box.querySelectorAll(".node").forEach((g) => {
    const q = +g.dataset.q,
      k = g.dataset.k;
    if (q < 2) button(g, "Filter by " + k, () => toggle(q ? "choice" : "check", k));
    else if (k === "Waiting for you") {
      button(g, "Open the next case waiting for you", next);
      hover(g, "Open the next case");
    }
  });
  const mine = Object.keys(state.mine),
    same = mine.filter((id) => state.mine[id] === suggestion(byId(id))).length;
  el("flowhint").innerHTML = mine.length
    ? "You decided " +
      mine.length +
      " and agreed with the agent on " +
      same +
      '. <button class="link" id="clear" style="font-size:inherit;padding:0">Start again</button>'
    : "From the alert, to the suggestion, to your decision";
  if (mine.length)
    el("clear").onclick = () => {
      state.mine = {};
      draw();
      show(state.open);
    };
}
function next() {
  const list = pick(),
    at = list.findIndex((c) => c.id === state.open),
    c = [...list.slice(at + 1), ...list.slice(0, at + 1)].find((c) => !state.mine[c.id]);
  if (c) show(c.id, true);
}

/* Six months as a circle. Each spoke is one day. Press play and the hand sweeps from January to June. */
let sweep = 0;
function clock(list) {
  cancelAnimationFrame(sweep);
  const days = new Map();
  list.forEach((c) =>
    c.txns.forEach((t) => {
      if (!t[4]) return;
      const d = t[0].slice(0, 10),
        v = days.get(d) || { in: 0, out: 0, who: new Set(), big: 0, top: null };
      v[credit(t[1]) ? "in" : "out"] += t[2];
      v.who.add(c.id);
      if (t[2] > v.big) {
        v.big = t[2];
        v.top = c;
      }
      days.set(d, v);
    }),
  );
  const R = 200,
    base = 102,
    all = [...days].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    k = 66 / Math.max(1, ...all.flatMap(([, v]) => [v.in, v.out])),
    index = (d) => Math.round((Date.parse(d) - Date.parse("2026-01-01")) / 864e5),
    turn = (n) => (n / 181) * Math.PI * 2 - Math.PI / 2,
    P = (r, a) => (R + r * Math.cos(a)).toFixed(1) + " " + (R + r * Math.sin(a)).toFixed(1);
  let s =
    '<svg viewBox="0 0 400 400" role="group" aria-label="Evidence transactions by day around a circle, January to June 2026"><circle cx="200" cy="200" r="' +
    (base + 66) +
    '" fill="none" stroke="#2b2b47"/>';
  MONTHS.forEach((n, i) => {
    const a = turn(index("2026-0" + (i + 1) + "-01")),
      b = a + Math.PI / 6;
    s +=
      '<path d="M' +
      P(base - 66, a) +
      "L" +
      P(base + 72, a) +
      '" stroke="#2b2b47"/><text x="' +
      (R + (base + 84) * Math.cos(b)).toFixed(1) +
      '" y="' +
      (R + (base + 84) * Math.sin(b) + 4).toFixed(1) +
      '" text-anchor="middle" style="font-size:14px;font-weight:600">' +
      n +
      "</text>";
  });
  s += '<circle cx="200" cy="200" r="' + base + '" fill="none" stroke="#a29abb"/>';
  all.forEach(([d, v]) => {
    const a = turn(index(d) + 0.5),
      who = 'class="spoke" data-day="' + index(d) + '" data-who="' + [...v.who].join(" ") + '"';
    if (v.in) s += "<path " + who + ' d="M' + P(base, a) + "L" + P(base + Math.max(3, v.in * k), a) + '" stroke="var(--in)"/>';
    if (v.out)
      s += "<path " + who + ' d="M' + P(base, a) + "L" + P(base - Math.max(3, v.out * k), a) + '" stroke="var(--look)"/>';
  });
  const box = el("clock"),
    rest = () => {
      el("ct").textContent = "▶ Play";
      el("cu").textContent = "six months";
      el("hand").setAttribute("d", "");
    };
  box.innerHTML =
    s +
    '<path id="hand" stroke="#fff" stroke-width="2" stroke-linecap="round"/><g id="go"><circle cx="200" cy="200" r="35" fill="var(--raise)" stroke="#5f587f"/><text id="ct" x="200" y="198" text-anchor="middle" class="big" style="font-size:14px;pointer-events:none"></text><text id="cu" x="200" y="214" text-anchor="middle" style="font-size:11.5px;pointer-events:none"></text></g></svg>';
  rest();
  const svg = box.firstChild,
    spokes = [...box.querySelectorAll(".spoke")];
  let playing = false;
  const stop = () => {
    cancelAnimationFrame(sweep);
    playing = false;
    spokes.forEach((p) => (p.style.opacity = ""));
    rest();
  };
  button(el("go"), "Play six months of evidence", () => {
    if (playing) return stop();
    playing = true;
    tip.style.opacity = 0;
    let t0 = null;
    const step = (t) => {
      t0 = t0 ?? t;
      const part = Math.min(1, (t - t0) / 8000),
        now = (calm ? Math.ceil(part * 6) / 6 : part) * 181;
      spokes.forEach((p) => (p.style.opacity = +p.dataset.day <= now ? 1 : 0.05));
      el("hand").setAttribute("d", "M" + P(36, turn(now)) + "L" + P(base + 66, turn(now)));
      const sum = all.reduce((a, [d, v]) => a + (index(d) <= now ? v.in : 0), 0);
      el("ct").textContent = when(new Date(Date.UTC(2026, 0, 1 + Math.min(180, Math.floor(now)))).toISOString());
      el("cu").textContent = "$" + Math.round(sum / 1e5) + "K in";
      if (part < 1) sweep = requestAnimationFrame(step);
      else
        setTimeout(() => {
          if (playing && document.contains(svg)) stop();
        }, 1600);
    };
    sweep = requestAnimationFrame(step);
  });
  const near = (e) => {
    const r = svg.getBoundingClientRect(),
      x = ((e.clientX - r.left) * 400) / r.width - R,
      y = ((e.clientY - r.top) * 400) / r.height - R,
      q = Math.hypot(x, y);
    if (q < 37 || q > 196) return null;
    const a = Math.atan2(y, x);
    let best = null,
      gap = 0.05;
    all.forEach((z) => {
      let d = Math.abs(turn(index(z[0]) + 0.5) - a);
      d = Math.min(d, Math.PI * 2 - d);
      if (d < gap) {
        gap = d;
        best = z;
      }
    });
    return best;
  };
  svg.onpointermove = (e) => {
    if (playing) return;
    const b = near(e);
    if (!b) {
      tip.style.opacity = 0;
      return;
    }
    const [d, v] = b;
    tip.innerHTML =
      "<b>" +
      when(d) +
      "</b>" +
      (v.in ? "In " + cash(v.in) + "<br>" : "") +
      (v.out ? "Out " + cash(v.out) + "<br>" : "") +
      [...v.who].join(", ");
    tip.style.opacity = 1;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14)) + "px";
    tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 12) + "px";
    if (v.who.size === 1) link(v.top.id);
  };
  svg.onpointerleave = () => (tip.style.opacity = 0);
  svg.onclick = (e) => {
    if (e.target.closest("#go") || playing) return;
    const b = near(e);
    if (b) {
      tip.style.opacity = 0;
      show(b[1].top.id, true);
    }
  };
}

const FIGURE =
  '<path d="M10 1a4.6 4.6 0 1 1 0 9.2A4.6 4.6 0 0 1 10 1Zm-4 11h8a4.500 4.500 0 0 1 4.500 4.500V25a1.900 1.900 0 0 1-3.800 0v-6.500h-.7V35a2 2 0 0 1-3.700 0v-8h-.6v8a2 2 0 0 1-3.700 0V18.500h-.7V25a1.900 1.900 0 0 1-3.800 0v-8.500A4.500 4.500 0 0 1 6 12Z"/>';
function people() {
  const list = pick("type"),
    box = el("people"),
    at = (c) => Object.keys(CHOICES).indexOf(suggestion(c));
  box.innerHTML = "";
  TYPES.forEach((k) => {
    const g = list.filter((c) => c.type === k).sort((x, y) => at(x) - at(y)),
      row = document.createElement("div");
    row.className = "crowd" + (state.type && state.type !== k ? " off" : "");
    row.dataset.type = k;
    row.innerHTML =
      '<button aria-pressed="' +
      (state.type === k) +
      '"><b>' +
      k +
      "</b><small>" +
      g.length +
      " of " +
      data.types[k] +
      '</small></button><span class="f">' +
      g
        .map(
          (c) =>
            '<svg viewBox="0 0 20 37" data-c="' +
            c.id +
            '" aria-hidden="true" fill="var(--' +
            (CHOICES[suggestion(c)] || "muted") +
            ')">' +
            FIGURE +
            "</svg>",
        )
        .join("") +
      "</span>";
    row.querySelector("button").onclick = () => toggle("type", k);
    row.querySelectorAll("svg").forEach((z) => {
      const c = byId(z.dataset.c);
      hover(z, "<b>" + c.id + "</b>" + suggestion(c) + "<br>" + mainCheck(c));
      z.onclick = () => show(c.id, true);
    });
    box.append(row);
  });
}

/* Eight petals: how far each measure pushed this customer up or down the model's list. */
const PETALS = [
    "Big month",
    "Many payments",
    "Branches used",
    "Unexpected cash",
    "Passed on",
    "Sent in parts",
    "Silence",
    "Cash taken out",
  ],
  FAR = Math.max(...data.cases.flatMap((c) => c.push.map(Math.abs)));
function flower(push) {
  let s =
    '<svg viewBox="0 0 360 236" role="img" aria-label="' +
    PETALS.map((p, i) => p + (push[i] >= 0 ? " up " : " down ") + Math.abs(push[i]).toFixed(1)).join(", ") +
    '"><circle cx="180" cy="118" r="74" fill="none" stroke="#2b2b47"/>';
  push.forEach((v, i) => {
    const a = i * 45 - 90,
      l = 13 + 61 * Math.sqrt(Math.min(1, Math.abs(v) / FAR)),
      w = Math.max(5, l * 0.27),
      up = v >= 0,
      r = (a * Math.PI) / 180,
      lx = 180 + 90 * Math.cos(r) * 1.08,
      ly = 118 + 96 * Math.sin(r);
    s +=
      '<path data-p="' +
      i +
      '" transform="rotate(' +
      a +
      ' 180 118)" d="M190 118C' +
      (190 + l * 0.35) +
      " " +
      (118 - w) +
      " " +
      (180 + l * 0.9) +
      " " +
      (118 - w) +
      " " +
      (180 + l + 6) +
      " 118C" +
      (180 + l * 0.9) +
      " " +
      (118 + w) +
      " " +
      (190 + l * 0.35) +
      " " +
      (118 + w) +
      ' 190 118Z" fill="' +
      (up ? "var(--docs)" : "#6f66a3") +
      '"/><text x="' +
      lx.toFixed(1) +
      '" y="' +
      (ly + 4).toFixed(1) +
      '" text-anchor="' +
      (Math.abs(Math.cos(r)) < 0.1 ? "middle" : Math.cos(r) > 0 ? "start" : "end") +
      '" style="font-size:12px' +
      (up ? ";fill:#fff" : "") +
      '">' +
      PETALS[i] +
      "</text>";
  });
  return s + '<circle cx="180" cy="118" r="9" fill="#fff"/></svg>';
}

/* A treemap: split the boxes into rows that stay close to square. */
function squares(items, x, y, w, h) {
  const out = [],
    all = items.reduce((a, i) => a + i.v, 0);
  if (!all) return out;
  const k = (w * h) / all;
  let left = items.map((i) => ({ ...i, a: i.v * k }));
  while (left.length) {
    const side = Math.min(w, h);
    let row = [],
      best = Infinity;
    while (row.length < left.length) {
      const t = left.slice(0, row.length + 1),
        s = t.reduce((a, i) => a + i.a, 0),
        worst = Math.max(...t.map((i) => Math.max((side * side * i.a) / (s * s), (s * s) / (side * side * i.a))));
      if (worst > best) break;
      best = worst;
      row = t;
    }
    const s = row.reduce((a, i) => a + i.a, 0),
      d = s / side;
    let p = 0;
    row.forEach((i) => {
      const l = i.a / d;
      out.push(w >= h ? { ...i, x, y: y + p, w: d, h: l } : { ...i, x: x + p, y, w: l, h: d });
      p += l;
    });
    if (w >= h) {
      x += d;
      w -= d;
    } else {
      y += d;
      h -= d;
    }
    left = left.slice(row.length);
  }
  return out;
}
function tree(list) {
  const box = el("tree"),
    W = Math.max(300, box.clientWidth),
    H = W < 420 ? 330 : 292,
    groups = CHECKS.map((k) => ({ k, items: list.filter((c) => mainCheck(c) === k).sort((a, b) => b.largest - a.largest) }))
      .filter((g) => g.items.length)
      .map((g) => ({ ...g, v: g.items.reduce((a, c) => a + c.largest, 0) }))
      .sort((a, b) => b.v - a.v);
  let s = '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" role="group" aria-label="Largest alert for each customer">';
  squares(groups, 0, 0, W, H).forEach((g) => {
    const col = SHADE[g.k],
      ink = col === "docs" || col === "fine" ? "#1a0a14" : "#fff";
    squares(
      g.items.map((c) => ({ c, v: c.largest })),
      g.x + 1.5,
      g.y + 19,
      g.w - 3,
      g.h - 20.5,
    ).forEach((b) => {
      s +=
        '<g class="mark" data-c="' +
        b.c.id +
        '"><rect x="' +
        (b.x + 0.8).toFixed(1) +
        '" y="' +
        (b.y + 0.8).toFixed(1) +
        '" width="' +
        Math.max(1, b.w - 1.6).toFixed(1) +
        '" height="' +
        Math.max(1, b.h - 1.6).toFixed(1) +
        '" rx="2" fill="var(--' +
        col +
        ')"/>' +
        (b.w > 38 && b.h > 20
          ? '<text x="' +
            (b.x + 6).toFixed(1) +
            '" y="' +
            (b.y + 16).toFixed(1) +
            '" style="fill:' +
            ink +
            ';font-size:12px;font-weight:600">' +
            b.c.id +
            "</text>"
          : "") +
        (b.w > 56 && b.h > 36
          ? '<text x="' +
            (b.x + 6).toFixed(1) +
            '" y="' +
            (b.y + 31).toFixed(1) +
            '" style="fill:' +
            ink +
            ';font-size:11.5px">' +
            cash(b.v) +
            "</text>"
          : "") +
        "</g>";
    });
    const short = {
      "Split cash deposits": "Split cash",
      "Money passed straight on": "Passed straight on",
      "Quiet account wakes up": "Quiet account",
      "Income far above profile": "High income",
    }[g.k];
    s +=
      '<text x="' +
      (g.x + 3).toFixed(1) +
      '" y="' +
      (g.y + 13).toFixed(1) +
      '" style="font-size:12px;font-weight:600;fill:#fff">' +
      (g.w > short.length * 6.6 ? short : short.split(" ")[0]) +
      "</text>";
  });
  box.innerHTML = s + "</svg>";
  box.querySelectorAll("g").forEach((g) => {
    const c = byId(g.dataset.c);
    g.setAttribute("tabindex", "0");
    g.setAttribute("role", "button");
    g.setAttribute("aria-label", c.id + ", " + cash(c.largest) + ", " + mainCheck(c));
    hover(g, "<b>" + cash(c.largest) + "</b>" + c.id + " · " + mainCheck(c) + "<br>Agent suggests: " + suggestion(c));
    const go = () => show(c.id, true);
    g.addEventListener("click", go);
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        go();
      }
    });
  });
}

/* What if the facts were different? Move a slider and the real model runs again. */
const TOP = MODEL.map((m, i) => Math.max(...data.cases.map((c) => c.facts[i]))),
  STEP = [0.1, 1, 1, 1, 1, 1, 1, 0.01],
  SAY = [
    (v) => "×" + v.toFixed(1),
    (v) => v.toFixed(0),
    (v) => v.toFixed(0),
    (v) => "×" + v.toFixed(0),
    (v) => v.toFixed(0),
    (v) => v.toFixed(0),
    (v) => v.toFixed(0) + " days",
    (v) => Math.round(v * 100) + "%",
  ];
function whatIf(c) {
  const facts = [...c.facts],
    place = (n, l, id) =>
      '<div class="place"><span>' +
      l +
      '</span><i><u id="' +
      id +
      '" style="left:' +
      ((n - 1) / (data.cases.length - 1)) * 100 +
      '%"></u></i><b id="' +
      id +
      'n">' +
      n +
      "</b></div>";
  el("why").innerHTML =
    '<div><h2>Can you change the model\'s mind?</h2><p id="mind" aria-live="polite"></p><div class="score"><b id="score"></b> of 100, the risk score for ' +
    c.id +
    "</div>" +
    place(c.points, "Points order", "pp") +
    place(c.model, "Risk model", "pm") +
    '<p class="ends"><span>Opened first</span><span>Opened last</span></p></div><div>' +
    MODEL.map(
      (m, i) =>
        '<label class="fact" title="' +
        esc(m.label) +
        '">' +
        PETALS[i] +
        '<input type="range" data-i="' +
        i +
        '" min="0" max="' +
        (STEP[i] < 1 ? (Math.ceil(TOP[i] / STEP[i]) * STEP[i]).toFixed(2) : Math.ceil(TOP[i])) +
        '" step="' +
        STEP[i] +
        '" value="' +
        facts[i] +
        '"><output></output></label>',
    ).join("") +
    '</div><div><div id="flower"></div><div class="key" style="justify-content:center"><span><i class="dot" style="background:var(--docs)"></i>Pushes up</span><span><i class="dot" style="background:#6f66a3"></i>Pushes down</span></div></div>';
  const rows = [...el("why").querySelectorAll(".fact")];
  function run() {
    const z = total(facts),
      n = rank(c, z),
      p = score(z),
      changed = facts.some((f, i) => f !== c.facts[i]);
    el("score").textContent = p.toFixed((p > 99.5 && p < 99.95) || p < 0.5 ? 1 : 0);
    el("pm").style.left = ((n - 1) / (data.cases.length - 1)) * 100 + "%";
    el("pmn").textContent = n;
    el("mind").innerHTML = changed
      ? (n === c.model
          ? "The model still puts " + c.id + " at number " + n + "."
          : '<b style="color:#fff">' + c.id + " moves from number " + c.model + " to number " + n + ".</b>") +
        ' Only the model\'s view changes, not the bank records. <button class="link" id="undo" style="padding:0">Put the facts back</button>'
      : "Drag a slider to change a fact about " +
        c.id +
        ". The score, the place in the list and the flower react. The agent does not see any of this.";
    if (changed)
      el("undo").onclick = () => {
        facts.splice(0, 8, ...c.facts);
        rows.forEach((r, i) => (r.querySelector("input").value = facts[i]));
        run();
      };
    rows.forEach((r, i) => {
      const input = r.querySelector("input");
      r.classList.toggle("new", facts[i] !== c.facts[i]);
      r.querySelector("output").textContent = SAY[i](facts[i]);
      input.style.setProperty("--p", (facts[i] / input.max) * 100 + "%");
    });
    const push = pushes(facts);
    el("flower").innerHTML = flower(push);
    el("flower")
      .querySelectorAll("[data-p]")
      .forEach((q) => {
        const i = +q.dataset.p;
        hover(
          q,
          "<b>" +
            PETALS[i] +
            ": " +
            SAY[i](facts[i]) +
            "</b>" +
            esc(MODEL[i].label) +
            "<br>" +
            (push[i] >= 0 ? "Pushes up" : "Pushes down") +
            " by " +
            Math.abs(push[i]).toFixed(1),
        );
      });
  }
  rows.forEach(
    (r, i) =>
      (r.querySelector("input").oninput = (e) => {
        facts[i] = +e.target.value;
        run();
      }),
  );
  run();
}

function board(list) {
  kpis(list);
  flow(list);
  clock(list);
  people();
  tree(list);
  document.querySelectorAll("#bump g").forEach((g) => g.classList.toggle("dim", !list.some((c) => c.id === g.dataset.c)));
}

function draw() {
  const list = pick(),
    done = Object.keys(state.mine).length;
  ["choice", "check", "type", "order"].forEach((k) => (el(k).value = state[k]));
  board(list);
  el("count").textContent = list.length + " of " + data.cases.length + " cases" + (done ? " · " + done + " decided" : "");
  el("list").innerHTML = "";
  list.forEach((c, i) => {
    const b = document.createElement("button");
    b.dataset.id = b.dataset.c = c.id;
    b.innerHTML =
      "<small>" +
      (i + 1) +
      "</small><span><b>" +
      c.id +
      "</b><em>" +
      mainCheck(c) +
      '</em></span><i class="tick' +
      (state.mine[c.id] ? " on" : "") +
      '" title="' +
      (state.mine[c.id] ? "You decided" : "Not decided") +
      '"></i>';
    b.onclick = () => show(c.id);
    el("list").append(b);
  });
  if (!list.length) {
    el("list").innerHTML = '<p style="padding:8px">No cases match. Press Reset.</p>';
    return;
  }
  if (!list.some((c) => c.id === state.open)) show(list[0].id);
  else mark();
}
const mark = () => {
  document.querySelectorAll("#list button").forEach((b) => b.setAttribute("aria-current", b.dataset.id === state.open));
  document.querySelectorAll(".strand").forEach((p) => p.classList.toggle("on", p.dataset.c === state.open));
  document.querySelectorAll("#bump g,#tree g,#people svg").forEach((g) => g.classList.toggle("sel", g.dataset.c === state.open));
};

function result(s) {
  const o = s.output || {};
  if (s.tool === "submit_note")
    return s.problems && s.problems.length
      ? "Sent back: " + s.problems.map(esc).join(" ")
      : "Every transaction, date, amount and percentage matches the records.";
  if (o.error) return "The tool refused: " + esc(o.error);
  if (s.tool === "read_alert")
    return o.alerts.map((a) => a.check + (a.times_seen > 1 ? " (" + a.times_seen + " times)" : "")).join(" · ");
  if (s.tool === "read_profile")
    return (
      o.type +
      ", " +
      o.monthly_income +
      " a month, " +
      (o.expected_monthly_cash === "$0" ? "no regular cash expected" : o.expected_monthly_cash + " in cash expected")
    );
  if (s.tool === "usual_months") {
    const v = o.months.map((m) => +m.money_in.replace(/[^0-9]/g, "")),
      x = Math.max(...v, 1);
    return (
      "Money in for each month. The biggest was $" +
      x.toLocaleString("en-AU") +
      '.<span class="months">' +
      o.months
        .map(
          (m, i) =>
            '<i style="height:' +
            Math.max(4, (v[i] / x) * 100) +
            '%" title="' +
            MONTHS[+m.month.slice(5) - 1] +
            " " +
            m.money_in +
            '"></i>',
        )
        .join("") +
      "</span>"
    );
  }
  if (s.tool === "list_transactions")
    return o.found + (o.found === 1 ? " transaction, " : " transactions, ") + o.total + " in total";
  if (s.tool === "follow_money")
    return (
      o.payment.amount +
      " followed for " +
      o.days_followed +
      " days: " +
      o.share_transferred +
      " sent on, " +
      o.share_taken_as_cash +
      " taken as cash"
    );
  if (s.tool === "compare_with_similar")
    return (
      (o.had_a_bigger_month || "None") +
      " of " +
      o.other_customers +
      " similar customers had a bigger month. " +
      (o.paid_in_more_cash || "None") +
      " paid in more cash."
    );
  return "";
}

let timer = [];
function play(c, slow) {
  timer.forEach(clearTimeout);
  timer = [];
  const box = el("steps");
  box.innerHTML = "";
  el("sheet").style.opacity = slow ? 0.25 : 1;
  c.steps.forEach((s, i) => {
    const add = () => {
      const li = document.createElement("li");
      li.dataset.n = i + 1;
      if (s.tool === "submit_note") li.className = s.problems && s.problems.length ? "bad" : "ok";
      li.innerHTML =
        "<q>" +
        esc(s.said || TOOLS[s.tool] || s.tool) +
        "</q><p>" +
        result(s) +
        "</p><details><summary>" +
        (TOOLS[s.tool] || esc(s.tool)) +
        ": see the raw " +
        (s.tool === "submit_note" ? "note" : "result") +
        "</summary><pre>" +
        esc(JSON.stringify(s.tool === "submit_note" ? s.input : { input: s.input, output: s.output }, null, 1)) +
        "</pre></details>";
      box.append(li);
      if (i === c.steps.length - 1) el("sheet").style.opacity = 1;
    };
    slow ? timer.push(setTimeout(add, 150 + i * 750)) : add();
  });
}

function show(id, jump) {
  const c = byId(id);
  if (!c) return;
  state.open = id;
  const n = c.note;
  el("work").innerHTML =
    '<div class="top"><div><span class="id">' +
    c.id +
    '</span> <span class="meta">' +
    c.type +
    " · " +
    cash(c.income) +
    ' a month on file</span></div><button class="chip" id="play">▶ Play the investigation</button></div><div class="key" style="margin:12px 0 4px"><span><i class="dot" style="background:var(--in)"></i>Money in</span><span><i class="dot" style="background:var(--out)"></i>Money out</span><span>Strong colour: evidence in the note.</span></div><div id="plot"></div><ol class="steps" id="steps"></ol>';
  el("sheet").innerHTML =
    '<div class="top"><h2>Case note</h2>' +
    (n ? '<span class="pill" style="--c:' + colour(n.recommendation) + '">' + n.recommendation + "</span>" : "") +
    "</div>" +
    (n
      ? "<p>" +
        esc(n.summary) +
        "</p><h3>Evidence, checked against the records</h3><table><tbody>" +
        [...n.evidence]
          .sort((a, b) => (a.date < b.date ? -1 : 1))
          .map(
            (e) =>
              '<tr data-e="' +
              e.date +
              " " +
              e.amount +
              '"><td style="white-space:nowrap">' +
              when(e.date) +
              "</td><td>" +
              esc(e.why) +
              '</td><td class="n">' +
              esc(e.amount) +
              '</td><td class="n" title="Matches the records" style="color:#ff8fd0">✓</td></tr>',
          )
          .join("") +
        "</tbody></table><h3>Could be innocent</h3>" +
        esc(n.innocent_explanation) +
        "<h3>Ask next</h3><ul>" +
        n.questions.map((q) => "<li>" + esc(q) + "</li>").join("") +
        "</ul>"
      : "<p>" + esc(c.status) + "</p>") +
    '<div class="decide"><h3>Your decision</h3><div class="choose" id="choose">' +
    choices("mine", state.mine[id]) +
    '</div><div id="verdict"></div></div>';
  el("choose")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          state.mine[id] = b.dataset.mine;
          el("choose")
            .querySelectorAll("button")
            .forEach((x) => x.setAttribute("aria-pressed", x === b));
          verdict(c);
          draw();
        }),
    );
  whatIf(c);
  el("play").onclick = () => play(c, !calm);
  plot(c);
  play(c, jump && !calm);
  verdict(c);
  mark();
  el("sheet")
    .querySelectorAll("tr")
    .forEach((r) => {
      const i = c.txns.findIndex((t) => t[4] && t[0].slice(0, 10) + " " + cash(t[2]) === r.dataset.e),
        glow = (on) =>
          el("plot")
            .querySelectorAll("rect")
            .forEach((z) => (z.style.opacity = on && +z.dataset.i !== i ? 0.12 : ""));
      r.onpointerenter = () => glow(true);
      r.onpointerleave = () => glow(false);
    });
  if (jump) el("room").scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
}
function verdict(c) {
  const m = state.mine[c.id],
    v = el("verdict");
  if (!m) {
    v.innerHTML = '<span class="meta">Pick one, then see the answer.</span>';
    return;
  }
  v.innerHTML =
    (c.note
      ? m === c.note.recommendation
        ? "You agree with the suggestion."
        : "You overruled the suggestion. That is your call to make."
      : "You decided without a note.") +
    ' <button class="link" id="reveal">Show the answer</button> <button class="link" id="onward">Next case →</button><p id="truth" hidden style="font-weight:600"></p>';
  el("onward").onclick = next;
  el("reveal").onclick = () => {
    el("truth").hidden = false;
    el("truth").textContent = (c.real ? "⚑ Needed a closer look: " : "✓ Honest customer: ") + c.answer + ".";
    el("reveal").remove();
  };
}

function plot(c) {
  const box = el("plot"),
    W = Math.max(300, box.clientWidth),
    H = 196,
    mi = Math.max(...c.txns.filter((t) => credit(t[1])).map((t) => t[2])),
    mo = Math.max(...c.txns.filter((t) => !credit(t[1])).map((t) => t[2]), 1),
    mid = Math.round(14 + Math.max(0.4, Math.min(0.8, mi / (mi + mo))) * 156),
    k = Math.min((mid - 12) / mi, (174 - mid) / mo),
    start = Date.parse("2026-01-01T00:00Z"),
    x = (t) => 8 + ((Date.parse(t.replace(" ", "T") + "Z") - start) / (181 * 864e5)) * (W - 20);
  let s =
    '<svg viewBox="0 0 ' +
    W +
    " " +
    H +
    '" width="100%" role="img" aria-label="Money in and out for ' +
    c.id +
    ', January to June 2026">';
  MONTHS.forEach((m, i) => {
    const p = x("2026-0" + (i + 1) + "-01 00:00");
    s += '<path d="M' + p + ' 8V178" stroke="#2b2b47"/><text x="' + (p + 4) + '" y="192">' + m + "</text>";
  });
  [0, 1].forEach((f) =>
    c.txns.forEach((t, i) => {
      if (t[4] !== f) return;
      const h = Math.max(2, t[2] * k),
        up = credit(t[1]);
      s +=
        '<rect data-i="' +
        i +
        '" x="' +
        (x(t[0]) - 3.5).toFixed(1) +
        '" y="' +
        (up ? mid - h : mid).toFixed(1) +
        '" width="7" height="' +
        h.toFixed(1) +
        '" rx="2" fill="var(--' +
        (up ? "in" : "out") +
        ')" opacity="' +
        (f ? 1 : 0.3) +
        '"/>';
    }),
  );
  box.innerHTML = s + '<path d="M8 ' + mid + "H" + (W - 10) + '" stroke="#a29abb"/></svg>';
  const svg = box.firstChild;
  svg.onpointermove = (e) => {
    const r = svg.getBoundingClientRect(),
      q = W / r.width,
      px = (e.clientX - r.left) * q,
      py = (e.clientY - r.top) * q;
    let best = null,
      d = 15;
    svg.querySelectorAll("rect").forEach((z) => {
      const g =
        Math.abs(+z.getAttribute("x") + 3.5 - px) +
        (+z.getAttribute("y") < mid - 0.1 === py < mid ? 0 : 20) -
        (c.txns[z.dataset.i][4] ? 2 : 0);
      if (g < d) {
        d = g;
        best = z;
      }
    });
    if (!best) {
      tip.style.opacity = 0;
      return;
    }
    const t = c.txns[best.dataset.i];
    tip.innerHTML = "<b>" + cash(t[2]) + "</b>" + when(t[0]) + " · " + KINDS[t[1]] + (t[3] ? " · " + t[3] : "");
    tip.style.opacity = 1;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14)) + "px";
    tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 12) + "px";
  };
  svg.onpointerleave = () => (tip.style.opacity = 0);
}

(function () {
  const honest = (k) =>
      [...data.cases]
        .sort((a, b) => a[k] - b[k])
        .slice(0, 10)
        .filter((c) => !c.real).length,
    word = (n) => (n === 0 ? "none" : String(n));
  el("orderhint").textContent =
    "Each line is one customer. On the left is the points order from the first project, on the right the new model. The first 10 by points include " +
    word(honest("points")) +
    " honest customers. The first 10 by the model include " +
    word(honest("model")) +
    ".";
  const W = Math.max(310, Math.min(620, el("bump").clientWidth)),
    A = 72,
    B = W - 72,
    q1 = A + (B - A) * 0.48,
    q2 = A + (B - A) * 0.52,
    step = 15.8,
    y = (n) => 24 + n * step,
    H = y(35) + 2,
    cut = y(10.5);
  let s =
    '<svg viewBox="0 0 ' +
    W +
    " " +
    H +
    '" role="group" aria-label="Customer order by points and by model"><text x="62" y="14" text-anchor="end" style="font-size:12.5px;font-weight:600;fill:#fff">Points</text><text x="' +
    (B + 10) +
    '" y="14" style="font-size:12.5px;font-weight:600;fill:#fff">Model</text><path d="M70 ' +
    cut +
    "H" +
    (B + 2) +
    '" stroke="var(--accent)" stroke-dasharray="5 5" opacity=".7"/>';
  [...data.cases]
    .sort((a, b) => b.real - a.real)
    .forEach((c) => {
      const a = y(c.points),
        b = y(c.model),
        col = "var(--" + (c.real ? "look" : "fine") + ")",
        ink = c.real ? "" : ";fill:#f8c6e4;font-weight:700";
      s +=
        '<g data-c="' +
        c.id +
        '" aria-label="' +
        c.id +
        ", " +
        (c.real ? "needs a closer look" : "honest") +
        ", points " +
        c.points +
        ", model " +
        c.model +
        '"><path d="M72 ' +
        a +
        "C" +
        q1 +
        " " +
        a +
        " " +
        q2 +
        " " +
        b +
        " " +
        B +
        " " +
        b +
        '" fill="none" stroke="transparent" stroke-width="13"/><path class="line" pathLength="1" d="M72 ' +
        a +
        "C" +
        q1 +
        " " +
        a +
        " " +
        q2 +
        " " +
        b +
        " " +
        B +
        " " +
        b +
        '" stroke="' +
        col +
        '" stroke-width="' +
        (c.real ? 2.4 : 4) +
        '"/><circle cx="72" cy="' +
        a +
        '" r="4" fill="' +
        col +
        '"/><circle cx="' +
        B +
        '" cy="' +
        b +
        '" r="4" fill="' +
        col +
        '"/><text x="62" y="' +
        (a + 4) +
        '" text-anchor="end" style="font-size:11.5px' +
        ink +
        '">' +
        (c.real ? "" : "✓ ") +
        c.id +
        '</text><text x="' +
        (B + 10) +
        '" y="' +
        (b + 4) +
        '" style="font-size:11.5px' +
        ink +
        '">' +
        c.id +
        (c.real ? "" : " ✓") +
        "</text></g>";
    });
  el("bump").innerHTML =
    s +
    '<text x="84" y="' +
    (cut + 15) +
    '" text-anchor="start" style="pointer-events:none;stroke-linejoin:round;font-size:12px;fill:var(--accent);paint-order:stroke;stroke:#141427;stroke-width:5px">The first 10 a person opens</text></svg>';
  el("bump")
    .querySelectorAll("g")
    .forEach((g) => {
      const c = byId(g.dataset.c);
      hover(g, "<b>" + c.id + (c.real ? "" : " ✓") + "</b>" + esc(c.answer) + "<br>Points: " + c.points + " · Model: " + c.model);
      button(g, g.getAttribute("aria-label"), () => openCase(c));
    });
  const seen = new IntersectionObserver(
    (e) => {
      if (e.some((x) => x.isIntersecting)) {
        el("bump").classList.add("seen");
        seen.disconnect();
      }
    },
    { threshold: 0.25 },
  );
  seen.observe(el("bump"));
})();

/* Each globe fills with the customers the model got right. Select one to hide that story from training, or show it again. */
el("hidden").innerHTML = data.hidden
  .map(
    (h, i) =>
      '<button class="globe"><svg viewBox="0 0 100 100" role="img"><defs><clipPath id="g' +
      i +
      '"><circle cx="50" cy="50" r="45"/></clipPath><linearGradient id="f' +
      i +
      '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e86cb6"/><stop offset="1" stop-color="#7d2a68"/></linearGradient></defs><g clip-path="url(#g' +
      i +
      ')"><rect width="100" height="100" fill="#0a0a18"/><g class="level" style="transform:translateY(100px)"><path class="wave" style="animation-delay:-' +
      i * 0.5 +
      's" d="M0 3Q12.5 -3 25 3T50 3T75 3T100 3T125 3T150 3T175 3T200 3V112H0Z" fill="url(#f' +
      i +
      ')"/></g></g><circle cx="50" cy="50" r="47" fill="none" stroke="#5f587f" stroke-width="2.500"/><text x="50" y="49" text-anchor="middle" class="big n" style="font-size:22px;paint-order:stroke;stroke:#0a0a18;stroke-width:4px"></text><text x="50" y="64" text-anchor="middle" style="font-size:11.5px;fill:#fff;paint-order:stroke;stroke:#0a0a18;stroke-width:3px">of ' +
      h.customers +
      "</text></svg>" +
      h.story +
      "<small>" +
      (h.needs_review ? "needs a look" : "honest") +
      "</small></button>",
  )
  .join("");
const GLOBES = [...el("hidden").children],
  told = data.hidden.map(() => "");
function fill(i, k) {
  const h = data.hidden[i],
    d = GLOBES[i],
    s = h[k] / h.customers;
  told[i] = k;
  d.querySelector(".n").textContent = h[k];
  d.setAttribute(
    "aria-label",
    h.story +
      ": " +
      h[k] +
      " of " +
      h.customers +
      " right when " +
      (k === "right_when_seen" ? "seen in" : "hidden from") +
      " training",
  );
  d.querySelector(".level").style.transform = "translateY(" + (s === 0 ? 103 : s === 1 ? -4 : 95 - 90 * s) + "px)";
  document.querySelectorAll("#seg button").forEach((b) =>
    b.setAttribute(
      "aria-pressed",
      told.every((x) => x === b.dataset.s),
    ),
  );
}
function story(k) {
  GLOBES.forEach((_, i) => setTimeout(() => fill(i, k), calm ? 0 : i * 70));
  el("hidhint").textContent =
    k === "right_when_seen"
      ? "Customers the model gets right in 20 unseen datasets, when every kind of story was in its training."
      : "The same test, but each story was removed from training first, so the model meets it for the first time.";
}
GLOBES.forEach(
  (d, i) =>
    (d.onclick = () => {
      const h = data.hidden[i];
      fill(i, told[i] === "right_when_seen" ? "right_when_hidden" : "right_when_seen");
      el("tell").innerHTML =
        '<b style="color:#fff">' +
        h.story +
        "</b>: " +
        h.right_when_seen +
        " of " +
        h.customers +
        " right with this story in training, " +
        h.right_when_hidden +
        " without it. A random forest got " +
        h.forest_right_when_hidden +
        " without it.";
    }),
);
el("tell").textContent = "Select a globe to put its story back into training.";
document.querySelectorAll("#seg button").forEach((b) => (b.onclick = () => story(b.dataset.s)));
story("right_when_hidden");

/* Plant an error in one real note. The answers were written by fact_check.py, not by this page. */
el("planted").innerHTML = data.planted
  .map(
    (p, r) =>
      '<button data-r="' +
      r +
      '" aria-pressed="false"><span>' +
      p.error +
      (p.known_gap ? " <small>known gap</small>" : "") +
      '</span><span class="d" aria-hidden="true">' +
      Array.from(
        { length: p.planted },
        (_, i) =>
          '<i class="' +
          (i < p.caught ? "y" : "") +
          '" style="--c:color-mix(in srgb,var(--docs) ' +
          Math.round((i / (p.planted - 1)) * 100) +
          '%,var(--look))"></i>',
      ).join("") +
      "</span><b>" +
      p.caught +
      " of " +
      p.planted +
      "</b></button>",
  )
  .join("");
let checking = 0;
function plant(p) {
  const c = byId("C259"),
    box = el("demo");
  clearTimeout(checking);
  if (!c || !c.note) {
    box.hidden = true;
    return;
  }
  const e = c.note.evidence[0],
    m = p && p.example_change.match(/^Evidence (ID|date|amount): (.+) became (.+)$/),
    add = p && p.example_change.match(/^Sentence added: (.+)$/),
    swap = p && p.example_change.match(/^Summary replaced: (.+)$/),
    cell = (k, v) => (m && m[1] === k ? "<del>" + esc(v) + "</del> <mark>" + esc(m[3]) + "</mark>" : esc(v));
  box.innerHTML =
    "<h3>The case note for " +
    c.id +
    "</h3><p>" +
    (swap ? "<mark>" + esc(swap[1]) + "</mark>" : esc(c.note.summary) + (add ? " <mark>" + esc(add[1]) + "</mark>" : "")) +
    "</p><p>Evidence: " +
    cell("ID", e.txn_id) +
    ", " +
    cell("date", e.date) +
    ", " +
    cell("amount", e.amount) +
    '</p><div class="answer" id="reply"></div>';
  const say = (cls, head, text) => {
    el("reply").className = "answer " + cls;
    el("reply").innerHTML = "<b>" + head + "</b>" + text;
  };
  if (!p) return say("", "Every fact matches", "Now pick an error and plant it in this note.");
  el("reply").innerHTML = 'Python is checking the note<div class="busy" style="margin-top:8px"></div>';
  checking = setTimeout(
    () =>
      p.example_answer
        ? say("", "Caught and sent back", esc(p.example_answer))
        : say(
            "miss",
            "This one gets through",
            (/\d/.test(p.example_change)
              ? "The checker found nothing wrong, because the amount is real. It cannot tell that the meaning has changed."
              : "The checker found nothing wrong, because there is no number, name or banned word to check.") +
              " A person has to read every note.",
          ),
    calm ? 0 : 900,
  );
}
document.querySelectorAll("#planted button").forEach(
  (b) =>
    (b.onclick = () => {
      document.querySelectorAll("#planted button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      plant(data.planted[b.dataset.r]);
      if (innerWidth < 1180) el("demo").scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    }),
);
plant(null);
draw();
let W0 = innerWidth;
addEventListener("resize", () => {
  if (innerWidth !== W0) {
    W0 = innerWidth;
    const l = pick();
    board(l);
    if (byId(state.open)) plot(byId(state.open));
  }
});
