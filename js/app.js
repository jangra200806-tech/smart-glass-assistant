(() => {
  "use strict";

  /* ------------------------------------------------------------------------
     Formatters & shared state
     ------------------------------------------------------------------------ */

  const currency = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const decimal = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });

  const copyStore = new Map();
  const initialEmptyMarkup = new Map();

  document.querySelectorAll(".output").forEach((output) => {
    initialEmptyMarkup.set(output.id, output.innerHTML);
  });

  const ERROR_MESSAGES = {
    missing_groq_key:
      "Server par GROQ_API_KEY set nahi hai. Vercel ke Environment Variables mein key add karke redeploy karein.",
    missing_serpapi_key:
      "Server par SERPAPI_API_KEY set nahi hai. Vercel ke Environment Variables mein key add karke redeploy karein.",
    invalid_input: "Input thoda chhota ya galat hai. Fields check karke dobara try karein.",
    invalid_json: "Request sahi format mein nahi thi. Page refresh karke dobara try karein.",
    rate_limited: "Bahut zyada requests ho gayi hain. Ek minute baad try karein.",
    upstream_timeout: "AI service ne time par jawab nahi diya. Thodi der baad try karein.",
    upstream_auth: "AI service ki API key galat lag rahi hai. GROQ_API_KEY check karein.",
    upstream_rate_limit: "AI service abhi busy hai. Ek minute baad try karein.",
    upstream_bad_request: "AI service request accept nahi kar payi. Input check karke try karein.",
    upstream_error: "AI service mein abhi koi dikkat hai. Thodi der baad try karein.",
    empty_response: "AI se khali jawab aaya. Dobara try karein.",
    invalid_ai_response: "AI ka jawab sahi format mein nahi aaya. Dobara try karein.",
    upstream_serp_auth: "SerpAPI key galat lag rahi hai. SERPAPI_API_KEY check karein.",
    upstream_serp_rate_limit: "SerpAPI ki limit puri ho gayi hai. Thodi der baad try karein.",
    upstream_serp_error: "Web search abhi fail ho gayi. Thodi der baad try karein.",
    network_error: "Server se connection nahi bana. Internet aur deployment check karein.",
    invalid_response: "Server se sahi jawab nahi aaya. Page refresh karke dobara try karein.",
    server_error: "Server par unexpected error aaya. Thodi der baad try karein."
  };

  const WARNING_MESSAGES = {
    missing_groq_key: "AI summary ke liye GROQ_API_KEY environment variable set nahi hai.",
    summary_unavailable:
      "AI summary abhi nahi ban payi, lekin source links neeche maujood hain."
  };

  function friendlyError(error) {
    if (error && error.code && ERROR_MESSAGES[error.code]) {
      return ERROR_MESSAGES[error.code];
    }
    if (error && error.status === 413) {
      return "Message bahut lamba hai. Chhota karke dobara try karein.";
    }
    return "Kuch galat ho gaya. Thodi der baad dobara try karein.";
  }

  /* ------------------------------------------------------------------------
     Tabs
     ------------------------------------------------------------------------ */

  const tabButtons = Array.from(document.querySelectorAll('[role="tab"]'));
  const tabPanels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

  function activateTab(name, options = {}) {
    const { focus = false, persist = true } = options;
    const validName = tabButtons.some((button) => button.dataset.tab === name) ? name : "reply";

    tabButtons.forEach((button) => {
      const isActive = button.dataset.tab === validName;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-selected", String(isActive));
      button.tabIndex = isActive ? 0 : -1;
      if (isActive) {
        if (focus) {
          button.focus();
        }
        if (typeof button.scrollIntoView === "function") {
          button.scrollIntoView({ block: "nearest", inline: "center" });
        }
      }
    });

    tabPanels.forEach((panel) => {
      const isActive = panel.id === `panel-${validName}`;
      panel.hidden = !isActive;
      panel.classList.toggle("is-active", isActive);
      if (isActive) {
        panel.style.animation = "none";
        void panel.offsetWidth;
        panel.style.animation = "";
      }
    });

    if (persist) {
      try {
        localStorage.setItem("sga:active-tab", validName);
      } catch {
        /* localStorage unavailable — ignore */
      }
    }
  }

  tabButtons.forEach((button, index) => {
    button.addEventListener("click", () => activateTab(button.dataset.tab));

    button.addEventListener("keydown", (event) => {
      let nextIndex = null;

      if (event.key === "ArrowRight") {
        nextIndex = (index + 1) % tabButtons.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (index - 1 + tabButtons.length) % tabButtons.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabButtons.length - 1;
      }

      if (nextIndex !== null) {
        event.preventDefault();
        activateTab(tabButtons[nextIndex].dataset.tab, { focus: true });
      }
    });
  });

  let savedTab = "reply";
  try {
    savedTab = localStorage.getItem("sga:active-tab") || "reply";
  } catch {
    savedTab = "reply";
  }
  activateTab(savedTab, { persist: false });

  /* ------------------------------------------------------------------------
     Helpers: errors, counters, output, loading, copy
     ------------------------------------------------------------------------ */

  const replyForm = document.getElementById("replyForm");
  const quoteForm = document.getElementById("quoteForm");
  const planForm = document.getElementById("planForm");
  const summaryForm = document.getElementById("summaryForm");
  const searchForm = document.getElementById("searchForm");

  function showError(form, message) {
    const element = form.querySelector(".form-error");
    if (!element) return;
    element.textContent = message;
    element.hidden = false;
  }

  function clearError(form) {
    const element = form.querySelector(".form-error");
    if (!element) return;
    element.textContent = "";
    element.hidden = true;
  }

  function updateCounter(field) {
    if (!field || !field.id) return;
    const counter = document.querySelector(`[data-counter-for="${field.id}"]`);
    if (!counter) return;
    counter.textContent = `${field.value.length} / ${field.maxLength}`;
  }

  ["replyMessage", "planTasks", "summaryMessage", "searchQuery"].forEach((id) => {
    const field = document.getElementById(id);
    if (!field) return;
    updateCounter(field);
    field.addEventListener("input", () => updateCounter(field));
  });

  function setCopyEnabled(targetId, enabled) {
    const button = document.querySelector(`[data-copy="${targetId}"]`);
    if (!button) return;
    button.disabled = !enabled;
    if (enabled) {
      button.textContent = "Copy";
      button.classList.remove("is-copied");
    }
  }

  function resetOutput(targetId) {
    const output = document.getElementById(targetId);
    if (!output) return;
    output.innerHTML = initialEmptyMarkup.get(targetId) || "";
    output.dataset.empty = "true";
    output.classList.remove("is-structured");
    copyStore.delete(targetId);
    setCopyEnabled(targetId, false);
  }

  function resetOutputForForm(form) {
    if (form && form.dataset.output) {
      resetOutput(form.dataset.output);
    }
  }

  function setOutputText(targetId, text) {
    const output = document.getElementById(targetId);
    if (!output) return;
    output.classList.remove("is-structured");
    output.dataset.empty = "false";
    output.textContent = text;
    copyStore.set(targetId, text);
    setCopyEnabled(targetId, true);
  }

  function setPanelLoading(panel, isLoading) {
    if (!panel) return;
    panel.querySelectorAll("[data-loading]").forEach((element) => {
      element.hidden = !isLoading;
    });
    const output = panel.querySelector(".output");
    if (output) {
      output.hidden = isLoading;
    }
    const resultCard = panel.querySelector(".result-card");
    if (resultCard) {
      resultCard.setAttribute("aria-busy", String(isLoading));
    }
  }

  function setFormBusy(form, isBusy) {
    form.dataset.busy = isBusy ? "true" : "false";
    form.setAttribute("aria-busy", String(isBusy));

    form.querySelectorAll("input, select, textarea, button").forEach((control) => {
      if (isBusy) {
        control.dataset.prevDisabled = control.disabled ? "true" : "false";
        control.disabled = true;
      } else {
        control.disabled = control.dataset.prevDisabled === "true";
        delete control.dataset.prevDisabled;
      }
    });

    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton) {
      submitButton.classList.toggle("is-loading", isBusy);
    }
  }

  function isFormBusy(form) {
    return form.dataset.busy === "true";
  }

  async function postJson(url, payload) {
    let response;

    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(payload)
      });
    } catch {
      const error = new Error("Network error");
      error.code = "network_error";
      throw error;
    }

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const error = new Error("Request failed");
      error.status = response.status;
      error.code =
        data && typeof data.error === "string" ? data.error : "server_error";
      throw error;
    }

    if (!data || typeof data !== "object") {
      const error = new Error("Invalid response");
      error.code = "invalid_response";
      throw error;
    }

    return data;
  }

  async function writeClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-1000px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();

    const copied = document.execCommand("copy");
    textarea.remove();

    if (!copied) {
      throw new Error("Copy failed");
    }
  }

  document.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", async () => {
      const targetId = button.dataset.copy;
      const text = copyStore.get(targetId);
      if (!text) return;

      try {
        await writeClipboard(text);
        button.textContent = "Copied!";
        button.classList.add("is-copied");
      } catch {
        button.textContent = "Copy fail";
      }

      window.setTimeout(() => {
        button.textContent = "Copy";
        button.classList.remove("is-copied");
      }, 1700);
    });
  });

  /* ------------------------------------------------------------------------
     Quotation calculation (JavaScript only)
     ------------------------------------------------------------------------ */

  const quoteFields = {
    customer: document.getElementById("quoteCustomer"),
    item: document.getElementById("quoteItem"),
    width: document.getElementById("quoteWidth"),
    height: document.getElementById("quoteHeight"),
    qty: document.getElementById("quoteQty"),
    rate: document.getElementById("quoteRate"),
    language: document.getElementById("quoteLanguage")
  };

  const quoteDisplay = {
    area: document.getElementById("quoteAreaDisplay"),
    rate: document.getElementById("quoteRateDisplay"),
    total: document.getElementById("quoteTotalDisplay")
  };

  const quoteSubmit = document.getElementById("quoteSubmit");

  function round2(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  function formatArea(value) {
    return `${decimal.format(round2(value))} sq ft`;
  }

  function getQuoteData() {
    const customerName = quoteFields.customer.value.trim();
    const item = quoteFields.item.value.trim();
    const widthRaw = quoteFields.width.value.trim();
    const heightRaw = quoteFields.height.value.trim();
    const qtyRaw = quoteFields.qty.value.trim();
    const rateRaw = quoteFields.rate.value.trim();
    const language = quoteFields.language.value;

    const width = Number(widthRaw);
    const height = Number(heightRaw);
    const quantity = Number(qtyRaw);
    const rate = Number(rateRaw);

    const fieldsFilled = Boolean(
      customerName &&
        item &&
        widthRaw !== "" &&
        heightRaw !== "" &&
        qtyRaw !== "" &&
        rateRaw !== ""
    );

    const numbersValid = Boolean(
      Number.isFinite(width) &&
        width > 0 &&
        Number.isFinite(height) &&
        height > 0 &&
        Number.isFinite(quantity) &&
        Number.isInteger(quantity) &&
        quantity >= 1 &&
        quantity <= 10000 &&
        Number.isFinite(rate) &&
        rate > 0
    );

    const valid = fieldsFilled && numbersValid;

    let areaPerPiece = 0;
    let totalArea = 0;
    let total = 0;

    if (numbersValid) {
      const rawAreaPerPiece = width * height;
      const rawTotalArea = rawAreaPerPiece * quantity;
      areaPerPiece = round2(rawAreaPerPiece);
      totalArea = round2(rawTotalArea);
      total = round2(rawTotalArea * rate);
    }

    return {
      valid,
      fieldsFilled,
      numbersValid,
      customerName,
      item,
      width,
      height,
      quantity,
      rate,
      language,
      areaPerPiece,
      totalArea,
      total
    };
  }

  function updateQuoteState() {
    const quote = getQuoteData();

    quoteDisplay.area.textContent = quote.valid ? formatArea(quote.totalArea) : "—";
    quoteDisplay.rate.textContent = quote.valid ? currency.format(quote.rate) : "—";
    quoteDisplay.total.textContent = quote.valid ? currency.format(quote.total) : "—";

    if (quoteSubmit && !isFormBusy(quoteForm)) {
      quoteSubmit.disabled = !quote.valid;
    }

    return quote;
  }

  if (quoteForm) {
    quoteForm.addEventListener("input", () => {
      clearError(quoteForm);
      updateQuoteState();
    });

    updateQuoteState();
  }

  /* ------------------------------------------------------------------------
     1. Customer Reply
     ------------------------------------------------------------------------ */

  replyForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isFormBusy(replyForm)) return;

    clearError(replyForm);

    const messageField = document.getElementById("replyMessage");
    const message = messageField.value.trim();
    const languageField = document.getElementById("replyLanguage");
    const language = languageField.value;

    if (message.length < 2) {
      showError(replyForm, "Pehle customer ka message likhein.");
      messageField.focus();
      return;
    }

    const panel = document.getElementById("panel-reply");
    resetOutput("replyOutput");
    setFormBusy(replyForm, true);
    setPanelLoading(panel, true);

    try {
      const data = await postJson("/api/chat", {
        mode: "customer_reply",
        message,
        language
      });

      if (typeof data.reply !== "string" || !data.reply.trim()) {
        const error = new Error("Invalid response");
        error.code = "invalid_response";
        throw error;
      }

      setOutputText("replyOutput", data.reply.trim());
    } catch (error) {
      showError(replyForm, friendlyError(error));
      resetOutput("replyOutput");
    } finally {
      setFormBusy(replyForm, false);
      setPanelLoading(panel, false);
    }
  });

  /* ------------------------------------------------------------------------
     2. Quotation message
     ------------------------------------------------------------------------ */

  quoteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isFormBusy(quoteForm)) return;

    clearError(quoteForm);
    const quote = updateQuoteState();

    if (!quote.fieldsFilled) {
      showError(quoteForm, "Customer ka naam, item, size, quantity aur rate — saare fields bharein.");
      return;
    }

    if (!quote.numbersValid) {
      showError(
        quoteForm,
        "Width, height, quantity aur rate sahi numbers hone chahiye. Quantity poori sankhya (1, 2, 3...) mein ho."
      );
      return;
    }

    const panel = document.getElementById("panel-quote");
    resetOutput("quoteOutput");
    setFormBusy(quoteForm, true);
    setPanelLoading(panel, true);

    try {
      const data = await postJson("/api/chat", {
        mode: "quotation",
        customerName: quote.customerName,
        item: quote.item,
        width: quote.width,
        height: quote.height,
        quantity: quote.quantity,
        rate: quote.rate,
        language: quote.language
      });

      if (typeof data.message !== "string" || !data.message.trim()) {
        const error = new Error("Invalid response");
        error.code = "invalid_response";
        throw error;
      }

      setOutputText("quoteOutput", data.message.trim());
    } catch (error) {
      showError(quoteForm, friendlyError(error));
      resetOutput("quoteOutput");
    } finally {
      setFormBusy(quoteForm, false);
      setPanelLoading(panel, false);
      updateQuoteState();
    }
  });

  /* ------------------------------------------------------------------------
     3. Aaj ka Plan
     ------------------------------------------------------------------------ */

  function timeToMinutes(value) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  }

  planForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isFormBusy(planForm)) return;

    clearError(planForm);

    const tasksField = document.getElementById("planTasks");
    const startField = document.getElementById("planStart");
    const endField = document.getElementById("planEnd");

    const tasks = tasksField.value
      .split(/\r?\n/)
      .map((task) => task.trim())
      .filter(Boolean);

    if (tasks.length === 0) {
      showError(planForm, "Kam se kam ek kaam likhein (har line mein ek).");
      tasksField.focus();
      return;
    }

    if (tasks.length > 12) {
      showError(planForm, "Ek baar mein maximum 12 kaam tak plan ban sakta hai. List chhoti karein.");
      tasksField.focus();
      return;
    }

    const startTime = startField.value;
    const endTime = endField.value;
    const startMinutes = timeToMinutes(startTime);
    const endMinutes = timeToMinutes(endTime);

    if (startMinutes === null || endMinutes === null) {
      showError(planForm, "Start aur end time sahi se chunein.");
      return;
    }

    if (endMinutes <= startMinutes) {
      showError(planForm, "Kaam khatam karne ka time shuru karne ke time ke baad hona chahiye.");
      endField.focus();
      return;
    }

    if (endMinutes - startMinutes < 30) {
      showError(planForm, "Plan ke liye kam se kam 30 minute ka time window chunein.");
      endField.focus();
      return;
    }

    const panel = document.getElementById("panel-plan");
    resetOutput("planOutput");
    setFormBusy(planForm, true);
    setPanelLoading(panel, true);

    try {
      const data = await postJson("/api/chat", {
        mode: "plan",
        tasks: tasks.join("\n"),
        startTime,
        endTime
      });

      if (typeof data.plan !== "string" || !data.plan.trim()) {
        const error = new Error("Invalid response");
        error.code = "invalid_response";
        throw error;
      }

      setOutputText("planOutput", data.plan.trim());
    } catch (error) {
      showError(planForm, friendlyError(error));
      resetOutput("planOutput");
    } finally {
      setFormBusy(planForm, false);
      setPanelLoading(panel, false);
    }
  });

  /* ------------------------------------------------------------------------
     4. Requirement Summary
     ------------------------------------------------------------------------ */

  function buildSummarySection(title, items, isQuestions, emptyText) {
    const section = document.createElement("section");
    section.className = `summary-section${isQuestions ? " questions" : ""}`;

    const head = document.createElement("div");
    head.className = "summary-section-head";

    const heading = document.createElement("h4");
    heading.textContent = title;

    const badge = document.createElement("span");
    badge.className = "count-badge";
    badge.textContent = String(items.length);

    head.append(heading, badge);
    section.append(head);

    if (items.length > 0) {
      const list = document.createElement("ol");
      list.className = "point-list";

      items.forEach((item) => {
        const li = document.createElement("li");
        li.textContent = item;
        list.append(li);
      });

      section.append(list);
    } else {
      const empty = document.createElement("p");
      empty.className = "summary-empty";
      empty.textContent = emptyText;
      section.append(empty);
    }

    return section;
  }

  function renderSummary(points, questions) {
    const output = document.getElementById("summaryOutput");
    output.replaceChildren();
    output.dataset.empty = "false";
    output.classList.add("is-structured");

    output.append(
      buildSummarySection("Short points", points, false, "Koi clear point nahi mila."),
      buildSummarySection(
        "Baaki sawaal",
        questions,
        true,
        "Abhi koi pending sawaal nahi."
      )
    );

    const copyLines = [
      "Short points:",
      ...points.map((point, index) => `${index + 1}. ${point}`),
      "",
      "Baaki sawaal:",
      ...(questions.length > 0
        ? questions.map((question, index) => `${index + 1}. ${question}`)
        : ["Koi pending sawaal nahi."])
    ];

    copyStore.set("summaryOutput", copyLines.join("\n"));
    setCopyEnabled("summaryOutput", true);
  }

  summaryForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isFormBusy(summaryForm)) return;

    clearError(summaryForm);

    const messageField = document.getElementById("summaryMessage");
    const message = messageField.value.trim();

    if (message.length < 30) {
      showError(
        summaryForm,
        "Summary ke liye kam se kam 30 characters ka message likhein."
      );
      messageField.focus();
      return;
    }

    const panel = document.getElementById("panel-summary");
    resetOutput("summaryOutput");
    setFormBusy(summaryForm, true);
    setPanelLoading(panel, true);

    try {
      const data = await postJson("/api/chat", {
        mode: "summary",
        message
      });

      const points = Array.isArray(data.points)
        ? data.points.map((point) => String(point).trim()).filter(Boolean).slice(0, 10)
        : [];

      const questions = Array.isArray(data.questions)
        ? data.questions
            .map((question) => String(question).trim())
            .filter(Boolean)
            .slice(0, 8)
        : [];

      if (points.length === 0) {
        const error = new Error("Invalid response");
        error.code = "invalid_response";
        throw error;
      }

      renderSummary(points, questions);
    } catch (error) {
      showError(summaryForm, friendlyError(error));
      resetOutput("summaryOutput");
    } finally {
      setFormBusy(summaryForm, false);
      setPanelLoading(panel, false);
    }
  });

  /* ------------------------------------------------------------------------
     5. Market Search
     ------------------------------------------------------------------------ */

  function isSafeHttpUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }

  function buildSourceItem(result, index) {
    const article = document.createElement("article");
    article.className = "source-item";

    const top = document.createElement("div");
    top.className = "source-top";

    const rank = document.createElement("span");
    rank.className = "source-rank";
    rank.textContent = String(index + 1);

    const sourceName = document.createElement("span");
    sourceName.className = "source-name";
    sourceName.textContent = result.source || "Web source";

    top.append(rank, sourceName);

    const titleLink = document.createElement("a");
    titleLink.className = "source-title";
    titleLink.href = result.link;
    titleLink.target = "_blank";
    titleLink.rel = "noopener noreferrer";
    titleLink.textContent = result.title || "Untitled result";

    const snippet = document.createElement("p");
    snippet.className = "source-snippet";
    snippet.textContent = result.snippet || "Is result mein koi snippet nahi hai.";

    const openLink = document.createElement("a");
    openLink.className = "source-open";
    openLink.href = result.link;
    openLink.target = "_blank";
    openLink.rel = "noopener noreferrer";
    openLink.textContent = "Source kholein ↗";

    article.append(top, titleLink, snippet, openLink);
    return article;
  }

  function renderSearch(data) {
    const output = document.getElementById("searchOutput");
    output.replaceChildren();
    output.dataset.empty = "false";
    output.classList.add("is-structured");

    const summary = String(data.summary || "").trim();

    const summaryBox = document.createElement("div");
    summaryBox.className = "search-summary";

    const summaryLabel = document.createElement("span");
    summaryLabel.className = "search-summary-label";
    summaryLabel.textContent = "AI Summary";

    const summaryText = document.createElement("p");
    summaryText.className = "search-summary-text";
    summaryText.textContent = summary;

    summaryBox.append(summaryLabel, summaryText);

    if (data.warning) {
      const warning = document.createElement("p");
      warning.className = "result-warning";
      warning.textContent =
        WARNING_MESSAGES[data.warning] ||
        "Result adhoora ho sakta hai. Neeche source links check karein.";
      summaryBox.append(warning);
    }

    output.append(summaryBox);

    const results = Array.isArray(data.results)
      ? data.results
          .filter(
            (item) =>
              item &&
              typeof item === "object" &&
              typeof item.link === "string" &&
              isSafeHttpUrl(item.link)
          )
          .slice(0, 5)
      : [];

    const sourcesHeading = document.createElement("div");
    sourcesHeading.className = "sources-heading";

    const sourcesTitle = document.createElement("h4");
    sourcesTitle.textContent = "Source links";

    const countBadge = document.createElement("span");
    countBadge.className = "count-badge";
    countBadge.textContent = String(results.length);

    sourcesHeading.append(sourcesTitle, countBadge);
    output.append(sourcesHeading);

    if (results.length > 0) {
      const list = document.createElement("div");
      list.className = "source-list";

      results.forEach((result, index) => {
        list.append(buildSourceItem(result, index));
      });

      output.append(list);
    } else {
      const empty = document.createElement("p");
      empty.className = "sources-empty";
      empty.textContent = "Is query ke liye koi source link nahi mila.";
      output.append(empty);
    }

    const copyLines = [
      summary,
      "",
      "Sources:",
      ...(results.length > 0
        ? results.map(
            (result, index) =>
              `${index + 1}. ${result.title || "Result"} — ${result.link}`
          )
        : ["Koi source link nahi mila."])
    ];

    copyStore.set("searchOutput", copyLines.join("\n"));
    setCopyEnabled("searchOutput", true);
  }

  searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isFormBusy(searchForm)) return;

    clearError(searchForm);

    const queryField = document.getElementById("searchQuery");
    const query = queryField.value.trim();

    if (query.length < 2) {
      showError(searchForm, "Search ke liye kam se kam 2 letters likhein.");
      queryField.focus();
      return;
    }

    const panel = document.getElementById("panel-search");
    resetOutput("searchOutput");
    setFormBusy(searchForm, true);
    setPanelLoading(panel, true);

    try {
      const data = await postJson("/api/search", { query });

      if (typeof data.summary !== "string" || !data.summary.trim()) {
        const error = new Error("Invalid response");
        error.code = "invalid_response";
        throw error;
      }

      renderSearch(data);
    } catch (error) {
      showError(searchForm, friendlyError(error));
      resetOutput("searchOutput");
    } finally {
      setFormBusy(searchForm, false);
      setPanelLoading(panel, false);
    }
  });

  document.querySelectorAll("[data-search-fill]").forEach((button) => {
    button.addEventListener("click", () => {
      if (isFormBusy(searchForm)) return;
      const queryField = document.getElementById("searchQuery");
      queryField.value = button.dataset.searchFill || "";
      updateCounter(queryField);
      clearError(searchForm);
      resetOutput("searchOutput");
      queryField.focus();
    });
  });

  /* ------------------------------------------------------------------------
     Examples & reset buttons
     ------------------------------------------------------------------------ */

  const EXAMPLES = {
    reply: {
      message:
        "Namaste, kya aap 10mm toughened glass ka partition lagate hain? Iska rate kya hai aur kitne din mein kaam ho jayega?",
      language: "Hinglish"
    },
    plan: {
      tasks:
        "Shop ka shutter kholna aur safai karna\nRamesh ji ko glass partition ka callback karna\nToughened glass ka site measurement visit\nAaj ki enquiries ka jawab dena\nStock aur pending orders check karna",
      startTime: "09:00",
      endTime: "18:00"
    },
    summary: {
      message:
        "Customer ko office ke liye frameless glass partition chahiye. Jagah lagbhag 12 feet width aur 9 feet height hai. Unhe 12mm toughened glass pasand hai, lekin budget abhi confirm nahi hai. Installation agle hafte chahiye, exact din tay nahi hua. Site Kaithal mein hai, building ki pehli manzil par hai. Lift available nahi hai. Customer ko rate per sq ft aur total estimate chahiye. Payment UPI se karenge, advance kitna hoga yeh poochna hai."
    },
    search: {
      query: "toughened glass partition price per sq ft India"
    }
  };

  document.querySelectorAll("[data-example]").forEach((button) => {
    button.addEventListener("click", () => {
      const kind = button.dataset.example;
      const example = EXAMPLES[kind];
      if (!example) return;

      if (kind === "reply") {
        if (isFormBusy(replyForm)) return;
        document.getElementById("replyMessage").value = example.message;
        document.getElementById("replyLanguage").value = example.language;
        updateCounter(document.getElementById("replyMessage"));
        clearError(replyForm);
        resetOutputForForm(replyForm);
        document.getElementById("replyMessage").focus();
      } else if (kind === "plan") {
        if (isFormBusy(planForm)) return;
        document.getElementById("planTasks").value = example.tasks;
        document.getElementById("planStart").value = example.startTime;
        document.getElementById("planEnd").value = example.endTime;
        updateCounter(document.getElementById("planTasks"));
        clearError(planForm);
        resetOutputForForm(planForm);
        document.getElementById("planTasks").focus();
      } else if (kind === "summary") {
        if (isFormBusy(summaryForm)) return;
        document.getElementById("summaryMessage").value = example.message;
        updateCounter(document.getElementById("summaryMessage"));
        clearError(summaryForm);
        resetOutputForForm(summaryForm);
        document.getElementById("summaryMessage").focus();
      } else if (kind === "search") {
        if (isFormBusy(searchForm)) return;
        document.getElementById("searchQuery").value = example.query;
        updateCounter(document.getElementById("searchQuery"));
        clearError(searchForm);
        resetOutputForForm(searchForm);
        document.getElementById("searchQuery").focus();
      }
    });
  });

  document.querySelectorAll("[data-reset-form]").forEach((button) => {
    button.addEventListener("click", () => {
      const form = document.getElementById(button.dataset.resetForm);
      if (!form || isFormBusy(form)) return;

      form.reset();
      clearError(form);
      resetOutputForForm(form);

      form.querySelectorAll("textarea, input").forEach((field) => updateCounter(field));

      if (form === quoteForm) {
        updateQuoteState();
      }
    });
  });
})();
