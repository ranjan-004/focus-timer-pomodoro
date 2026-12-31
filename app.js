(() => {
  const STORAGE_KEY = "focusflow_state_v1";
  const RING_RADIUS = 114;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

  const DEFAULT_STATE = {
    theme: "dark",
    soundEnabled: true,
    settings: {
      focus: 25,
      short: 5,
      long: 15,
      dailyGoal: 4,
      autoStartBreak: false,
    },
    tasks: [],
    activeTaskId: null,
    history: [],
    completedSessionsSinceLong: 0,
  };

  let state = loadState();
  let mode = "focus";
  let remainingSeconds = state.settings.focus * 60;
  let totalSeconds = remainingSeconds;
  let isRunning = false;
  let timerId = null;

  const els = {
    ringProgress: document.getElementById("ringProgress"),
    timeDisplay: document.getElementById("timeDisplay"),
    statusLabel: document.getElementById("statusLabel"),
    activeTaskLabel: document.getElementById("activeTaskLabel"),
    startPauseBtn: document.getElementById("startPauseBtn"),
    resetBtn: document.getElementById("resetBtn"),
    skipBtn: document.getElementById("skipBtn"),
    modeTabs: Array.from(document.querySelectorAll(".mode-tab")),
    themeToggle: document.getElementById("themeToggle"),
    soundToggle: document.getElementById("soundToggle"),
    settingsBtn: document.getElementById("settingsBtn"),
    settingsDialog: document.getElementById("settingsDialog"),
    settingsForm: document.getElementById("settingsForm"),
    closeSettingsBtn: document.getElementById("closeSettingsBtn"),
    cancelSettingsBtn: document.getElementById("cancelSettingsBtn"),
    focusMinutesInput: document.getElementById("focusMinutesInput"),
    shortMinutesInput: document.getElementById("shortMinutesInput"),
    longMinutesInput: document.getElementById("longMinutesInput"),
    dailyGoalInput: document.getElementById("dailyGoalInput"),
    autoStartBreakInput: document.getElementById("autoStartBreakInput"),
    taskForm: document.getElementById("taskForm"),
    taskTitleInput: document.getElementById("taskTitleInput"),
    taskEstInput: document.getElementById("taskEstInput"),
    taskList: document.getElementById("taskList"),
    clearDoneBtn: document.getElementById("clearDoneBtn"),
    historyList: document.getElementById("historyList"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    sessionsToday: document.getElementById("sessionsToday"),
    minutesToday: document.getElementById("minutesToday"),
    goalPercent: document.getElementById("goalPercent"),
    goalBarFill: document.getElementById("goalBarFill"),
    goalCaptionText: document.getElementById("goalCaptionText"),
    streakBadge: document.getElementById("streakBadge"),
  };

  els.ringProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
  els.ringProgress.style.strokeDashoffset = "0";

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_STATE),
        ...parsed,
        settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        history: Array.isArray(parsed.history) ? parsed.history : [],
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function todayKey(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function playChime() {
    if (!state.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.14;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.48);
      });
    } catch {
      // Ignore Web Audio errors on restricted browsers
    }
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    els.themeToggle.textContent = state.theme === "dark" ? "☀️" : "🌙";
    els.soundToggle.textContent = state.soundEnabled ? "🔔" : "🔕";
  }

  function setMode(nextMode, autoStart = false) {
    stopTimer();
    mode = nextMode;
    document.body.setAttribute("data-mode", mode);
    totalSeconds = Math.max(1, state.settings[mode]) * 60;
    remainingSeconds = totalSeconds;

    els.modeTabs.forEach((tab) => {
      const active = tab.dataset.mode === mode;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    updateTimerUI();
    if (autoStart) startTimer();
  }

  function updateTimerUI() {
    const timeStr = formatTime(remainingSeconds);
    els.timeDisplay.textContent = timeStr;
    document.title = `${timeStr} — FocusFlow`;

    const progress = totalSeconds > 0 ? (totalSeconds - remainingSeconds) / totalSeconds : 0;
    els.ringProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE * progress}`;

    if (isRunning) {
      els.statusLabel.textContent = mode === "focus" ? "Stay locked in" : "Take a breather";
      els.startPauseBtn.textContent = "Pause";
    } else {
      els.statusLabel.textContent = remainingSeconds === totalSeconds ? "Ready" : "Paused";
      els.startPauseBtn.textContent = remainingSeconds === totalSeconds ? "Start" : "Resume";
    }

    const activeTask = state.tasks.find((t) => t.id === state.activeTaskId);
    els.activeTaskLabel.textContent = activeTask ? activeTask.title : "None selected";
  }

  function startTimer() {
    if (isRunning) return;
    isRunning = true;
    timerId = setInterval(() => {
      remainingSeconds -= 1;
      if (remainingSeconds <= 0) {
        remainingSeconds = 0;
        updateTimerUI();
        completeSession();
        return;
      }
      updateTimerUI();
    }, 1000);
    updateTimerUI();
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    isRunning = false;
    updateTimerUI();
  }

  function completeSession() {
    stopTimer();
    playChime();

    const activeTask = state.tasks.find((t) => t.id === state.activeTaskId);

    if (mode === "focus") {
      state.completedSessionsSinceLong += 1;
      if (activeTask) {
        activeTask.completed = (activeTask.completed || 0) + 1;
      }
      state.history.unshift({
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`,
        mode: "focus",
        minutes: state.settings.focus,
        task: activeTask ? activeTask.title : "General Focus",
        date: todayKey(),
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      });
      state.history = state.history.slice(0, 40);
      saveState();
      renderAll();

      const nextBreak = state.completedSessionsSinceLong % 4 === 0 ? "long" : "short";
      setMode(nextBreak, state.settings.autoStartBreak);
    } else {
      saveState();
      setMode("focus", false);
    }
  }

  function calculateStreak() {
    const focusDays = new Set(
      state.history.filter((entry) => entry.mode === "focus").map((entry) => entry.date)
    );
    let streak = 0;
    const cursor = new Date();
    if (!focusDays.has(todayKey(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (focusDays.has(todayKey(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function renderStats() {
    const today = todayKey();
    const todayFocus = state.history.filter((h) => h.mode === "focus" && h.date === today);
    const sessions = todayFocus.length;
    const minutes = todayFocus.reduce((sum, item) => sum + item.minutes, 0);
    const goal = Math.max(1, state.settings.dailyGoal);
    const percent = Math.min(100, Math.round((sessions / goal) * 100));

    els.sessionsToday.textContent = String(sessions);
    els.minutesToday.textContent = `${minutes}m`;
    els.goalPercent.textContent = `${percent}%`;
    els.goalBarFill.style.width = `${percent}%`;
    els.goalCaptionText.textContent = `${sessions} / ${goal} focus sessions completed`;
    els.streakBadge.textContent = `🔥 ${calculateStreak()} day streak`;
  }

  function renderTasks() {
    els.taskList.innerHTML = "";
    if (!state.tasks.length) {
      els.taskList.innerHTML = '<li class="empty-state">No tasks yet. Add one above to link it to your timer.</li>';
      return;
    }

    state.tasks.forEach((task) => {
      const li = document.createElement("li");
      li.className = `task-item${task.id === state.activeTaskId ? " active" : ""}${task.done ? " done" : ""}`;

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(task.done);
      checkbox.addEventListener("click", (e) => {
        e.stopPropagation();
        task.done = checkbox.checked;
        saveState();
        renderTasks();
      });

      const title = document.createElement("span");
      title.className = "task-title";
      title.textContent = task.title;

      const meta = document.createElement("span");
      meta.className = "task-meta";
      meta.textContent = `${task.completed || 0}/${task.estimate}`;

      const del = document.createElement("button");
      del.className = "task-delete";
      del.type = "button";
      del.textContent = "✕";
      del.setAttribute("aria-label", `Delete ${task.title}`);
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        state.tasks = state.tasks.filter((t) => t.id !== task.id);
        if (state.activeTaskId === task.id) state.activeTaskId = null;
        saveState();
        renderAll();
      });

      li.addEventListener("click", () => {
        state.activeTaskId = state.activeTaskId === task.id ? null : task.id;
        saveState();
        renderAll();
      });

      li.append(checkbox, title, meta, del);
      els.taskList.appendChild(li);
    });
  }

  function renderHistory() {
    els.historyList.innerHTML = "";
    if (!state.history.length) {
      els.historyList.innerHTML = '<li class="empty-state">Completed focus sessions will appear here.</li>';
      return;
    }

    state.history.slice(0, 10).forEach((entry) => {
      const li = document.createElement("li");
      li.className = "history-item";

      const left = document.createElement("span");
      left.textContent = entry.task;

      const right = document.createElement("span");
      right.className = "muted";
      right.textContent = `${entry.minutes}m · ${entry.timestamp}`;

      li.append(left, right);
      els.historyList.appendChild(li);
    });
  }

  function renderAll() {
    applyTheme();
    renderStats();
    renderTasks();
    renderHistory();
    updateTimerUI();
  }

  // Event listeners
  els.startPauseBtn.addEventListener("click", () => (isRunning ? stopTimer() : startTimer()));
  els.resetBtn.addEventListener("click", () => setMode(mode, false));
  els.skipBtn.addEventListener("click", () => {
    const next = mode === "focus" ? "short" : "focus";
    setMode(next, false);
  });

  els.modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => setMode(tab.dataset.mode, false));
  });

  els.themeToggle.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    saveState();
    applyTheme();
  });

  els.soundToggle.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    saveState();
    applyTheme();
  });

  els.taskForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = els.taskTitleInput.value.trim();
    const estimate = Math.max(1, Math.min(12, Number(els.taskEstInput.value) || 1));
    if (!title) return;

    const newTask = {
      id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      title,
      estimate,
      completed: 0,
      done: false,
    };
    state.tasks.unshift(newTask);
    if (!state.activeTaskId) state.activeTaskId = newTask.id;
    els.taskTitleInput.value = "";
    els.taskEstInput.value = "1";
    saveState();
    renderAll();
  });

  els.clearDoneBtn.addEventListener("click", () => {
    state.tasks = state.tasks.filter((t) => !t.done);
    if (!state.tasks.some((t) => t.id === state.activeTaskId)) {
      state.activeTaskId = null;
    }
    saveState();
    renderAll();
  });

  els.clearHistoryBtn.addEventListener("click", () => {
    state.history = [];
    saveState();
    renderStats();
    renderHistory();
  });

  function openSettings() {
    els.focusMinutesInput.value = state.settings.focus;
    els.shortMinutesInput.value = state.settings.short;
    els.longMinutesInput.value = state.settings.long;
    els.dailyGoalInput.value = state.settings.dailyGoal;
    els.autoStartBreakInput.checked = state.settings.autoStartBreak;
    els.settingsDialog.showModal();
  }

  els.settingsBtn.addEventListener("click", openSettings);
  els.closeSettingsBtn.addEventListener("click", () => els.settingsDialog.close());
  els.cancelSettingsBtn.addEventListener("click", () => els.settingsDialog.close());

  els.settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    state.settings.focus = Math.max(1, Math.min(120, Number(els.focusMinutesInput.value) || 25));
    state.settings.short = Math.max(1, Math.min(30, Number(els.shortMinutesInput.value) || 5));
    state.settings.long = Math.max(1, Math.min(60, Number(els.longMinutesInput.value) || 15));
    state.settings.dailyGoal = Math.max(1, Math.min(20, Number(els.dailyGoalInput.value) || 4));
    state.settings.autoStartBreak = els.autoStartBreakInput.checked;
    saveState();
    els.settingsDialog.close();
    setMode(mode, false);
    renderStats();
  });

  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || els.settingsDialog.open) return;

    if (e.code === "Space") {
      e.preventDefault();
      isRunning ? stopTimer() : startTimer();
    } else if (e.key.toLowerCase() === "r") {
      setMode(mode, false);
    } else if (e.key === "1") {
      setMode("focus", false);
    } else if (e.key === "2") {
      setMode("short", false);
    } else if (e.key === "3") {
      setMode("long", false);
    }
  });

  document.body.setAttribute("data-mode", mode);
  renderAll();
})();
