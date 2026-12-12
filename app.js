/* AI 비서실 대시보드
 * - 세션 토큰은 sessionStorage 에만 저장한다.
 * - 401 이 오면 즉시 로그아웃 화면으로 돌아간다.
 * - 비밀값은 이 파일에 없다. config.js 의 클라이언트 ID·릴레이 주소만 쓴다.
 */
(() => {
  "use strict";

  const CFG = window.AI_OFFICE_CONFIG || {};
  const RELAY = String(CFG.relayUrl || "").replace(/\/+$/, "");
  const CLIENT_ID = String(CFG.googleClientId || "");

  const SS = window.sessionStorage;
  const K = {
    session: "aiOffice.session",
    direct: "aiOffice.direct",
    tab: "aiOffice.tab",
    mode: "aiOffice.mode",
    turns: "aiOffice.turns",
    target: "aiOffice.target",
    tidy: "aiOffice.tidyAt",
  };

  const DIRECT_POLL_MS = 25000; // 지시 답변 확인
  const ROOM_POLL_MS = 28000;   // 채팅방 피드 동기화

  const state = {
    session: null,
    tab: "direct",
    mode: "one",
    turns: 4,
    target: "agent-room",
    direct: [],
    feed: [],
    tidiedAt: SS.getItem(K.tidy) || "",
    directTimer: null,
    roomTimer: null,
    busy: false,
    configured: Boolean(RELAY && CLIENT_ID && !RELAY.includes("REPLACE-WITH") && !CLIENT_ID.includes("REPLACE-WITH")),
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const LABEL = { "agent-room": "메타 뮤즈", pickle: "피클 AI" };
  const SHORT = { "agent-room": "뮤즈", pickle: "피클AI" };
  const AVATAR = { "agent-room": "뮤", muse: "뮤", pickle: "피", me: "나" };

  // ---------------------------------------------------------------- 유틸
  function readSession() {
    try {
      const raw = SS.getItem(K.session);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.token) return null;
      if (parsed.expiresAt && Date.now() / 1000 > parsed.expiresAt) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function saveSession(session) {
    state.session = session;
    SS.setItem(K.session, JSON.stringify(session));
  }

  function clock(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  async function api(path, options = {}) {
    if (!RELAY) throw new Error("릴레이 주소가 설정되지 않았습니다(config.js).");
    const headers = { "Content-Type": "application/json" };
    if (state.session && state.session.token) headers.Authorization = `Bearer ${state.session.token}`;
    let response;
    try {
      response = await fetch(RELAY + path, {
        method: options.method || "GET",
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
    } catch (_) {
      throw new Error("릴레이에 연결하지 못했어요. Render가 잠들었거나 주소가 다를 수 있어요.");
    }
    if (response.status === 401) {
      // 세션이 있을 때만 만료로 처리한다. 로그인 전 요청이 401 을 받아도 로그인 화면을 그대로 둔다.
      if (state.session) logout("세션이 만료됐어요. 다시 로그인해 주세요.");
      throw new Error("unauthorized");
    }
    let data = {};
    try {
      data = await response.json();
    } catch (_) {
      data = {};
    }
    if (!response.ok) {
      const detail = typeof data.detail === "string" ? data.detail : data.detail ? JSON.stringify(data.detail) : "";
      throw new Error(detail || `요청이 실패했어요 (${response.status})`);
    }
    return data;
  }

  // ---------------------------------------------------------------- 로그인
  function showLogin(message) {
    $("#app-view").classList.add("hidden");
    $("#login-view").classList.remove("hidden");
    const errorNode = $("#login-error");
    if (message) {
      errorNode.textContent = message;
    }
    if (!state.configured) {
      const missing = [];
      if (!RELAY || RELAY.includes("REPLACE-WITH")) missing.push("릴레이 주소(relayUrl)");
      if (!CLIENT_ID || CLIENT_ID.includes("REPLACE-WITH")) missing.push("구글 클라이언트 ID(googleClientId)");
      errorNode.textContent = `config.js 에 ${missing.join(" · ")} 를 넣어 주세요.`;
    }
  }

  function showApp() {
    $("#login-view").classList.add("hidden");
    $("#app-view").classList.remove("hidden");
    $("#who-email").textContent = state.session ? state.session.email : "";
  }

  function logout(message) {
    state.session = null;
    SS.removeItem(K.session);
    stopTimers();
    showLogin(message || "");
  }

  const googleCallback = async (response) => {
    $("#login-error").textContent = "";
    try {
      const data = await api("/api/auth/google", { method: "POST", body: { id_token: response.credential } });
      saveSession({ token: data.token, email: data.email, expiresAt: data.expires_at });
      showApp();
      startTimers();
      loadDirect();
      if (state.tab === "room") loadFeed();
    } catch (error) {
      if (error.message !== "unauthorized") $("#login-error").textContent = error.message;
    }
  };

  function initGoogle() {
    if (!state.configured) {
      showLogin();
      return;
    }
    if (!window.google || !window.google.accounts) return;
    const slot = $("#gsi-button");
    slot.innerHTML = "";
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: googleCallback,
      ux_mode: "popup",
      auto_select: false,
    });
    window.google.accounts.id.renderButton(slot, {
      type: "standard",
      theme: "filled_black",
      size: "large",
      shape: "pill",
      text: "signin_with",
      logo_alignment: "left",
      locale: "ko",
      width: 280,
    });
  }

  window.__gsiReady = () => initGoogle();

  // ---------------------------------------------------------------- 탭
  function setTab(tab) {
    state.tab = tab;
    SS.setItem(K.tab, tab);
    $$(".tab").forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    $("#panel-direct").classList.toggle("hidden", tab !== "direct");
    $("#panel-room").classList.toggle("hidden", tab !== "room");
    if (tab === "room") {
      if (state.session) loadFeed();
      else renderFeed();
    } else if (state.session) {
      loadDirect();
    }
  }

  function setTarget(target) {
    state.target = target;
    SS.setItem(K.target, target);
    $$("[data-target]").forEach((button) => {
      button.classList.toggle("active", button.dataset.target === target);
    });
  }

  function setMode(mode) {
    state.mode = mode;
    SS.setItem(K.mode, mode);
    $$("[data-mode]").forEach((button) => button.classList.toggle("active", button.dataset.mode === mode));
    $("#turn-pills").classList.toggle("hidden", mode !== "meeting");
    updateComposerText();
  }

  function setTurns(turns) {
    state.turns = turns;
    SS.setItem(K.turns, String(turns));
    $$("#turn-pills button").forEach((button) => {
      button.classList.toggle("active", Number(button.dataset.turns) === turns);
    });
    updateComposerText();
  }

  function updateComposerText() {
    const input = $("#room-input");
    const hint = $("#room-hint");
    if (state.mode === "one") {
      input.placeholder = "예) 이번 주 5학년 일정 3줄로 정리해 줘";
      hint.textContent = "1회 질문 — 한 번 묻고 한 번 답합니다.";
      return;
    }
    const rounds = Math.floor(state.turns / 2);
    input.placeholder = `회의 주제를 한 줄로 (${state.turns}턴)`;
    hint.textContent =
      `${state.turns}턴 자동 회의 — 뮤즈 기획 → 피클 실행검토를 ${rounds}바퀴 돌고 ` +
      (state.turns % 2 === 0 ? "피클이 마무리합니다." : "뮤즈가 마무리합니다.");
  }

  // ---------------------------------------------------------------- 탭1: 지시
  function loadDirect() {
    state.direct = readDirect();
    renderDirect();
    pollDirect();
  }

  function readDirect() {
    try {
      const parsed = JSON.parse(SS.getItem(K.direct) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveDirect() {
    SS.setItem(K.direct, JSON.stringify(state.direct));
  }

  function renderDirect() {
    const list = $("#direct-list");
    list.innerHTML = "";
    if (!state.direct.length) {
      list.appendChild(el("p", "empty", "아직 지시한 게 없어요. 아래에 한 줄 적어 보세요."));
      return;
    }
    state.direct
      .slice()
      .reverse()
      .forEach((item) => {
        const card = el("article", "card");
        const top = el("div", "card-top");
        const target = el("div", "card-target");
        target.appendChild(el("span", `dot ${item.target === "pickle" ? "pickle" : "muse"}`));
        target.appendChild(el("span", null, LABEL[item.target] || item.target));
        target.appendChild(el("span", "small muted", clock(item.createdAt)));
        const badge = el("span", `badge-state${item.reply ? " done" : ""}`, item.reply ? "답변 도착" : "대기 중");
        top.appendChild(target);
        top.appendChild(badge);
        card.appendChild(top);
        card.appendChild(el("p", "card-q", item.message));
        const answer = el("div", `card-a${item.reply ? "" : " waiting"}`, item.reply || "답변을 기다리고 있어요…");
        card.appendChild(answer);
        list.appendChild(card);
      });
  }

  async function pollDirect() {
    if (!state.session || state.tab !== "direct") return;
    const mine = state.direct.filter((item) => !item.reply);
    if (!mine.length) return;
    try {
      const data = await api("/api/muse-chat/replies?limit=50");
      const byId = new Map((data.items || []).map((item) => [item.id, item]));
      const fresh = [];
      let changed = false;
      state.direct.forEach((item) => {
        const served = byId.get(item.id);
        if (served && served.reply && !item.reply) {
          item.reply = served.reply;
          item.repliedAt = served.replied_at;
          fresh.push(item.id);
          changed = true;
        }
      });
      if (changed) {
        saveDirect();
        renderDirect();
        // 화면에 띄웠으니 바로 확인(ack) 처리한다.
        if (fresh.length) await api("/api/muse-chat/ack", { method: "POST", body: { ids: fresh } }).catch(() => {});
      }
      $("#direct-sync").textContent = `${clock(new Date().toISOString())} 확인 · 25초마다`;
    } catch (error) {
      if (error.message !== "unauthorized") $("#direct-sync").textContent = "확인 실패 · 다시 시도합니다";
    }
  }

  async function sendDirect(event) {
    event.preventDefault();
    const input = $("#direct-input");
    const message = input.value.trim();
    if (!message || state.busy) return;
    state.busy = true;
    $("#direct-send").disabled = true;
    $("#direct-error").textContent = "";
    try {
      const data = await api("/api/muse-chat/send", {
        method: "POST",
        body: { message, target: state.target, meeting_turns: 1 },
      });
      state.direct.push({
        id: data.item.id,
        message: data.item.message,
        target: data.item.source,
        createdAt: data.item.created_at,
        reply: null,
      });
      saveDirect();
      renderDirect();
      input.value = "";
      setTimeout(pollDirect, 1500);
    } catch (error) {
      if (error.message !== "unauthorized") $("#direct-error").textContent = error.message;
    } finally {
      state.busy = false;
      $("#direct-send").disabled = false;
    }
  }

  // ---------------------------------------------------------------- 탭2: 채팅방
  async function loadFeed() {
    $("#room-status").textContent = "불러오는 중…";
    try {
      const data = await api("/api/agent-chat/feed?limit=100");
      state.feed = data.items || [];
      renderFeed();
      updateStatus(data.server_time);
    } catch (error) {
      if (error.message !== "unauthorized") {
        $("#room-status").textContent = "불러오지 못했어요";
        $("#room-error").textContent = error.message;
      }
    }
  }

  function topicOnly(message) {
    const text = String(message || "");
    return text.replace(/^\[자동 회의\s*\d+\s*\/\s*\d+\]\s*주제\s*:\s*/, "").trim();
  }

  function sourceKey(item) {
    return item.source === "pickle" ? "pickle" : "muse";
  }

  function bubble(item, who, text, turnIndex) {
    const wrap = el("div", `msg ${who === "me" ? "right" : "left"}`);
    if (who !== "me") wrap.appendChild(el("div", `avatar ${who}`, AVATAR[who] || "?"));
    const body = el("div", "bubble-wrap");
    const nameRow = el("div", "name-row");
    nameRow.appendChild(el("span", null, who === "me" ? "나" : LABEL[who === "pickle" ? "pickle" : "agent-room"]));
    if (turnIndex) nameRow.appendChild(el("span", "turn-badge", `${turnIndex}/${item.max_turns}`));
    nameRow.appendChild(el("span", null, clock(who === "me" ? item.created_at : item.replied_at || item.created_at)));
    body.appendChild(nameRow);
    body.appendChild(el("div", `bubble ${who}`, text));
    wrap.appendChild(body);
    return wrap;
  }

  function relayBadge(item) {
    const who = SHORT[item.source === "pickle" ? "pickle" : "agent-room"];
    const done = item.status === "done";
    const text = `🤝 회의 ${item.turn_index}/${item.max_turns} · ${who}에게 ${done ? "전달 완료" : "전달 중"}`;
    return el("div", `relay-badge${done ? " done" : ""}`, text);
  }

  function renderFeed() {
    const feed = $("#chat-feed");
    feed.innerHTML = "";
    const visible = state.feed.filter((item) => !state.tidiedAt || (item.created_at || "") > state.tidiedAt);

    if (state.tidiedAt) {
      const row = el("div", "day-tools");
      row.appendChild(el("span", "relay-badge", `정리됨 · ${clock(state.tidiedAt)} 이전 대화 숨김`));
      feed.appendChild(row);
    }
    if (!visible.length) {
      feed.appendChild(el("p", "empty", "아직 대화가 없어요. 아래에 주제를 적으면 뮤즈와 피클이 회의를 시작합니다."));
      return;
    }

    visible.forEach((item) => {
      const isMeeting = Boolean(item.meeting_id);
      if (isMeeting && Number(item.turn_index) >= 2) {
        feed.appendChild(relayBadge(item)); // 중계문은 한 줄 배지로 접는다
      } else if (isMeeting) {
        // 1턴: 머리말을 떼고 주제 원문만
        feed.appendChild(bubble(item, sourceKey(item), topicOnly(item.message) || item.topic || "", item.turn_index));
      } else {
        feed.appendChild(bubble(item, "me", item.message));
      }
      if (item.reply) {
        feed.appendChild(bubble(item, sourceKey(item), item.reply, isMeeting ? item.turn_index : null));
      }
    });

    const pending = state.feed.filter((item) => item.status === "pending");
    const pendingInTidy = pending.filter((item) => !state.tidiedAt || (item.created_at || "") > state.tidiedAt);
    if (pendingInTidy.length) {
      const who = LABEL[pendingInTidy[pendingInTidy.length - 1].source] || "상대";
      feed.appendChild(el("div", "typing", `${who}가 답하는 중…`));
    }
    feed.scrollTop = feed.scrollHeight;
  }

  function updateStatus(serverTime) {
    const pending = state.feed.filter((item) => item.status === "pending");
    const when = clock(serverTime || new Date().toISOString());
    if (pending.length) {
      const last = pending[pending.length - 1];
      const who = LABEL[last.source] || "상대";
      const meeting = last.meeting_id ? ` (회의 ${last.turn_index}/${last.max_turns})` : "";
      $("#room-status").textContent = `다음 답변을 기다려요 · ${who}${meeting}`;
    } else {
      $("#room-status").textContent = `대기 중인 답변 없음 · ${when} 동기화`;
    }
  }

  async function sendRoom(event) {
    event.preventDefault();
    const input = $("#room-input");
    const message = input.value.trim();
    if (!message || state.busy) return;
    state.busy = true;
    $("#room-send").disabled = true;
    $("#room-error").textContent = "";
    const meeting = state.mode === "meeting";
    try {
      await api("/api/muse-chat/send", {
        method: "POST",
        body: {
          message,
          target: state.target,
          meeting_turns: meeting ? state.turns : 1,
        },
      });
      input.value = "";
      await loadFeed();
    } catch (error) {
      if (error.message !== "unauthorized") $("#room-error").textContent = error.message;
    } finally {
      state.busy = false;
      $("#room-send").disabled = false;
    }
  }

  // ---------------------------------------------------------------- 폴링
  function stopTimers() {
    clearTimeout(state.directTimer);
    clearTimeout(state.roomTimer);
    state.directTimer = null;
    state.roomTimer = null;
  }

  function startTimers() {
    stopTimers();
    const loopDirect = async () => {
      if (!state.session) return;
      if (!document.hidden && state.tab === "direct") await pollDirect();
      state.directTimer = setTimeout(loopDirect, DIRECT_POLL_MS);
    };
    const loopRoom = async () => {
      if (!state.session) return;
      if (!document.hidden && state.tab === "room") await loadFeed();
      state.roomTimer = setTimeout(loopRoom, ROOM_POLL_MS);
    };
    state.directTimer = setTimeout(loopDirect, DIRECT_POLL_MS);
    state.roomTimer = setTimeout(loopRoom, ROOM_POLL_MS);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !state.session) return;
    if (state.tab === "room") loadFeed();
    else pollDirect();
  });

  // ---------------------------------------------------------------- 이벤트
  function wire() {
    $$(".tab").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));
    $$("[data-target]").forEach((button) => button.addEventListener("click", () => setTarget(button.dataset.target)));
    $$("[data-mode]").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.mode)));
    $$("#turn-pills button").forEach((button) =>
      button.addEventListener("click", () => setTurns(Number(button.dataset.turns)))
    );
    $("#direct-form").addEventListener("submit", sendDirect);
    $("#room-form").addEventListener("submit", sendRoom);
    $("#logout-btn").addEventListener("click", () => logout(""));

    $("#tidy-btn").addEventListener("click", () => {
      state.tidiedAt = new Date().toISOString();
      SS.setItem(K.tidy, state.tidiedAt);
      $("#undo-btn").classList.remove("hidden");
      renderFeed();
    });
    $("#undo-btn").addEventListener("click", () => {
      state.tidiedAt = "";
      SS.removeItem(K.tidy);
      $("#undo-btn").classList.add("hidden");
      renderFeed();
    });

    $$("textarea").forEach((area) => {
      area.addEventListener("input", () => {
        area.style.height = "auto";
        area.style.height = `${Math.min(area.scrollHeight, 140)}px`;
      });
      area.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          area.form.dispatchEvent(new Event("submit", { cancelable: true }));
        }
      });
    });
  }

  // ---------------------------------------------------------------- 시작
  function boot() {
    wire();
    // 세션을 먼저 복원한다. 탭 복원이 먼저 요청을 보내 401 로 로그아웃되는 일을 막는다.
    const session = readSession();
    if (session) state.session = session;
    state.tab = SS.getItem(K.tab) === "room" ? "room" : "direct";
    state.mode = SS.getItem(K.mode) === "meeting" ? "meeting" : "one";
    const savedTurns = Number(SS.getItem(K.turns));
    state.turns = [4, 6, 8].includes(savedTurns) ? savedTurns : 4;
    state.target = SS.getItem(K.target) === "pickle" ? "pickle" : "agent-room";
    if (state.tidiedAt) $("#undo-btn").classList.remove("hidden");

    setTarget(state.target);
    setMode(state.mode);
    setTurns(state.turns);
    setTab(state.tab);

    if (session) {
      showApp();
      startTimers();
      loadDirect();
      api("/api/me").catch(() => {});
    } else {
      showLogin("");
    }
    initGoogle();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
