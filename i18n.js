(() => {
  "use strict";

  const DICT = {
    zh: {
      pageTitle: "SNOWCRAFT 打雪仗",
      skipToGame: "跳至遊戲區域",
      subtitle: "經典打雪仗 · 現代重製版",
      toolbarLabel: "遊戲控制列",
      arenaLabel: "Snowcraft 打雪仗遊戲競技場",
      bestLabel: "最高分",
      pauseBtn: "暫停",
      resumeBtn: "繼續遊戲",
      pauseAria: "暫停遊戲",
      resumeAria: "繼續遊戲",
      soundOn: "音效",
      soundOff: "靜音",
      muteAria: "關閉音效",
      unmuteAria: "開啟音效",
      startSubtitle: "經典打雪仗 · 現代重製版",
      startControls: "按住紅隊角色拖曳閃躲，放開即可蓄力投擲雪球",
      startBtn: "開始遊戲",
      pauseTitle: "遊戲已暫停",
      pauseHint: "按 P / Esc 或點擊下方按鈕繼續對戰",
      gameOverTitle: "遊戲結束",
      restartBtn: "再玩一次",
      howtoTitle: "玩法說明",
      howtoChip: "支援滑鼠與觸控",
      howto1: [["🖱️ ", false], ["點擊並按住", true], ["下方紅隊角色即可選取並開始蓄力", false]],
      howto2: [["↔️ ", false], ["拖曳移動", true], ["角色閃躲敵方雪球（紅隊活動區為下半場）", false]],
      howto3: [["❄️ ", false], ["放開滑鼠或手指", true], ["朝方向投擲雪球，按住越久力道越強", false]],
      howto4: [["🎯 ", false], ["過關目標：", true], ["擊倒所有綠隊敵人即可進入下一關", false]],
      howto5: [["❤️ ", false], ["體力規則：", true], ["紅隊每位可承受 2 次命中，綠隊 3 次", false]],
      howto6: [["💀 ", false], ["結束條件：", true], ["紅隊全員倒下時遊戲結束，會自動保存最高分", false]],
      footerCopy: "Snowcraft 打雪仗網頁遊戲",
      footerNote: "按 P 或 Esc 可隨時暫停遊戲",
      level: "第 ",
      levelSuffix: " 關",
      stageClear: "過關！",
      scoreLabel: "本次分數：",
      bestRecordLabel: "歷史最高：",
      newBestLabel: "🎉 刷新最高分紀錄！",
      langBtn: "EN",
      langAria: "切換語言為英文"
    },
    en: {
      pageTitle: "SNOWCRAFT Snowball Fight",
      skipToGame: "Skip to game arena",
      subtitle: "Classic Snowball Fight · Modern Remake",
      toolbarLabel: "Game controls",
      arenaLabel: "Snowcraft snowball fight arena",
      bestLabel: "Best",
      pauseBtn: "Pause",
      resumeBtn: "Resume",
      pauseAria: "Pause game",
      resumeAria: "Resume game",
      soundOn: "Sound",
      soundOff: "Muted",
      muteAria: "Mute sound effects",
      unmuteAria: "Unmute sound effects",
      startSubtitle: "Classic Snowball Fight · Modern Remake",
      startControls: "Press and drag a red teammate to dodge, release to throw a charged snowball",
      startBtn: "Start Game",
      pauseTitle: "Game Paused",
      pauseHint: "Press P / Esc or click below to continue",
      gameOverTitle: "Game Over",
      restartBtn: "Play Again",
      howtoTitle: "How to Play",
      howtoChip: "Mouse & Touch Ready",
      howto1: [["🖱️ ", false], ["Press and hold", true], [" a red teammate to select and charge", false]],
      howto2: [["↔️ ", false], ["Drag to dodge", true], [" incoming snowballs (bottom half territory)", false]],
      howto3: [["❄️ ", false], ["Release", true], [" to throw — holding longer increases throw power", false]],
      howto4: [["🎯 ", false], ["Objective: ", true], ["knock out every green enemy to clear the stage", false]],
      howto5: [["❤️ ", false], ["Health: ", true], ["red teammates take 2 hits, green enemies take 3 hits", false]],
      howto6: [["💀 ", false], ["Game Over: ", true], ["ends when all red teammates fall; best score is saved", false]],
      footerCopy: "Snowcraft Snowball Fight Web Game",
      footerNote: "Press P or Esc anytime to pause",
      level: "Level ",
      levelSuffix: "",
      stageClear: "Stage Clear!",
      scoreLabel: "Score: ",
      bestRecordLabel: "Best Score: ",
      newBestLabel: "🎉 New High Score!",
      langBtn: "中文",
      langAria: "Switch language to Traditional Chinese"
    }
  };

  const STORAGE_KEY = "snowcraft_lang";

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors in private browsing or restricted embeds
    }
  }

  function getLang() {
    const saved = readStorage(STORAGE_KEY);
    return saved === "en" ? "en" : "zh";
  }

  function t(key) {
    const lang = getLang();
    const val = DICT[lang] && DICT[lang][key];
    if (val !== undefined) return val;
    const zhVal = DICT.zh[key];
    return zhVal !== undefined ? zhVal : key;
  }

  function renderRichText(el, value) {
    if (Array.isArray(value)) {
      const frag = document.createDocumentFragment();
      value.forEach(([text, isStrong]) => {
        if (isStrong) {
          const strong = document.createElement("strong");
          strong.textContent = text;
          frag.appendChild(strong);
        } else {
          frag.appendChild(document.createTextNode(text));
        }
      });
      el.replaceChildren(frag);
    } else if (typeof value === "string") {
      el.textContent = value;
    }
  }

  function applyI18n() {
    const lang = getLang();
    document.documentElement.lang = lang === "en" ? "en" : "zh-Hant";

    document.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.getAttribute("data-i18n");
      const val = t(key);
      if (val != null) renderRichText(el, val);
    });

    document.querySelectorAll("[data-i18n-aria]").forEach(el => {
      const key = el.getAttribute("data-i18n-aria");
      const val = t(key);
      if (typeof val === "string") el.setAttribute("aria-label", val);
    });

    document.title = t("pageTitle");

    const langBtn = document.getElementById("lang-toggle");
    if (langBtn) {
      langBtn.textContent = t("langBtn");
      langBtn.setAttribute("aria-label", t("langAria"));
    }

    const yearEl = document.getElementById("year");
    if (yearEl) {
      yearEl.textContent = String(new Date().getFullYear());
    }
  }

  function toggleLang() {
    const next = getLang() === "zh" ? "en" : "zh";
    writeStorage(STORAGE_KEY, next);
    applyI18n();
    if (window.SNOWCRAFT_ON_LANG_CHANGE) window.SNOWCRAFT_ON_LANG_CHANGE();
  }

  window.SNOWCRAFT_I18N = { t, getLang, readStorage, writeStorage };

  document.addEventListener("DOMContentLoaded", () => {
    applyI18n();
    const langBtn = document.getElementById("lang-toggle");
    if (langBtn) langBtn.addEventListener("click", toggleLang);
  });
})();
