"use strict";

// Dashboard, featured posters and Now Showing catalogue.

function screeningsToday(index) {
  return db.screens.filter(s => s.film === index && s.date === today).sort((a, b) => a.time.localeCompare(b.time));
}
function quickShowtimes(index) {
  const title = films[index].name;
  return screeningsToday(index).map(s => button(timeLabel(s.time), "start-screen", s.id, {
    kind: "slim", disabled: Boolean(halls[s.hall].fault), extra:`aria-label="${e(title + " " + timeLabel(s.time))}"`
  })).join("");
}
function showingFilms() {
  const lineup = [1, 4, 2, 7, 6, 0, 3, 5];
  return lineup.filter(index => db.screens.some(s => s.film === index && s.date >= today));
}
function posterStage(selected, mode) {
  const lineup = showingFilms();
  const at = lineup.indexOf(selected);
  const posters = [ - 2, - 1, 0, 1, 2].map(offset => {
    const index = lineup[(at + offset + lineup.length) % lineup.length], film = films[index];
    return `<button type="button" class="stage-poster" data-position="${offset}" data-do="${offset === 0 ? (mode === "programme" ? "select-film": "poster-sale"): "stage-film"}" data-id="${offset === 0 ? index: mode + "|" + index}"
      aria-label="${e(offset === 0 ? "Choose showtimes for " + film.name: "Highlight " + film.name)}" aria-pressed="${offset === 0}">${poster(index, "stage-title")}</button>`;
  }).join("");
  return `<div class="poster-stage" role="group" aria-label="Now showing posters">${posters}
    <button type="button" class="icon-button stage-arrow prev" aria-label="Previous featured movie" data-do="stage-step" data-id="${mode}|-1">${icon("left")}</button>
    <button type="button" class="icon-button stage-arrow next" aria-label="Next featured movie" data-do="stage-step" data-id="${mode}|1">${icon("chevron")}</button>
    </div>`;
}
function changeStageFilm(arg, step = false) {
  const [mode, value] = arg.split("|"), lineup = showingFilms();
  const current = mode === "dashboard" ? featuredMovie: programmeMovie;
  const next = step ? lineup[(lineup.indexOf(current) + Number(value) + lineup.length) % lineup.length]: Number(value);
  if (!lineup.includes(next)) return;
  if (mode === "dashboard") featuredMovie = next;
  else programmeMovie = next;
  render(true);
}
function dashboard() {
  const quick = mayManage()
    ? [["chart", "Demand analytics", "See sales by film", "analytics"], ["screen", "Screenings", "Manage theatre changes", "screenings"], ["message", "Open cases", "Review guest escalations", "cases"], ["approval", "Approval queue", "Review requests", "approvals"]]
    : role === "Guest Services"
    ? [["message", "Open cases", "Resume a guest issue", "cases"], ["scan", "Verify a ticket", "Scan or look up", "admissions"], ["ticket", "Change tickets", "Change a film, date or showtime", "exchanges"], ["devices", "Hearing assist", "Check device readiness", "devices"]]
    : [["ticket", "Sell tickets", "Pick a film and seats", "movies"], ["food", "Food & drinks", "Open concessions", "concessions"], ["saved", "Resume an order", "Find a paused sale", "saved"], ["help", "Help & shortcuts", "Tips and keyboard keys", "help"]];
  const showing = [0, 2, 3].filter(index => index !== featuredMovie).map(index => {
    const film = films[index];
    return `<div class="movie-row">
      ${movieId(index, `${film.rating} · ${film.time} min`, "screening-thumbnail")}
      <div class="time-slots">${quickShowtimes(index)}</div>
    </div>`;
  }).join("");
  const notices = [];
  const fault = db.screens.find(s => s.date === today && halls[s.hall].fault);
  if (fault) notices.push(noticeLink("warning", "warn", halls[fault.hall].name + " unavailable",`${films[fault.film].name} · ${timeLabel(fault.time)}`, mayManage() ? "edit-move": "staff-fault", fault.id));
  if (serviceAccess() && db.devices["HA-01"].state !== "Available" && db.devices["HA-01"].state !== "Issued") notices.push(noticeLink("devices", "warn", "HA-01 needs attention", db.devices["HA-01"].support ? "Support requested": "Hearing-assist device needs charging", "device", "HA-01"));
  const pendingCount = mayManage() ? approvalEntries().filter(([, request]) => request.status === "Pending").length : 0;
  if (pendingCount) notices.push(noticeLink("approval", "", "Requests awaiting review", pendingCount + " pending", "go", "approvals"));
  const film = films[featuredMovie];
  const hasDraft = order() && !order().issued;
  return `<div class="quick" aria-label="Quick actions">${quick.map(([glyph, title, desc, id]) =>`<button data-do="nav" data-id="${id}"><span class="quick-icon">${icon(glyph)}</span><span><strong>${title}</strong><small>${desc}</small></span></button>`).join("")}</div>
    ${mayHandOffFood() ? deliveriesPanel(): ""}
    ${mayManage() ?`<div id="dashboard-staff-messages">${dashboardStaffMessage()}</div>`: ""}
    <section class="dashboard-hero" aria-labelledby="dashboard-title"><div class="hero-copy">
    <h1 class="hero-title" id="dashboard-title">Now <span>Showing</span></h1>
    <div aria-live="polite"><strong class="feature-title">${e(film.name)}</strong><span class="feature-meta">${film.rating} · ${film.time} min</span></div>
    <div class="time-slots" aria-label="Featured movie showtimes">${quickShowtimes(featuredMovie)}</div>
    <div class="actions">${button("Start a sale", "new", "ticket", {kind: "primary", glyph: "ticket"})}
      ${hasDraft ? button("Current order", "resume-active", "", {kind: "light"}): ""}
      ${mayManage() ? "" : button("Send message", "compose-staff-message", "", {kind: "light", glyph: "message"})}</div></div>${posterStage(featuredMovie, "dashboard")}</section>
    <div class="dashboard-secondary">${panel("Today’s screenings", showing, button("Browse movies", "nav", "movies", {kind: "slim"}), "flush")}
    <div>${panel("Needs attention", notices.join("") || '<p class="empty">No open equipment or screening issues.</p>', "", "flush")}</div></div>`;
}
function noticeLink(glyph, tone, title, description, action, id) {
  return `<button class="notice-row" data-do="${action}" data-id="${e(id)}"><span class="notice-icon ${tone}">${icon(glyph)}</span><span><strong>${e(title)}</strong><small>${e(description)}</small></span>${icon("chevron")}</button>`;
}

function cardResults() {
  const found = showingFilms().map(index => ({film: films[index], index})).filter(({film}) => film.name.toLowerCase().includes(movieQuery.toLowerCase().trim()));
  const last = Math.max(0, Math.ceil(found.length / 5) - 1);
  moviePage = Math.min(last, Math.max(0, moviePage));
  if (!found.length) return '<p class="empty" role="status">No films match. Try part of a movie title.</p>';
  return `<div class="catalog">${found.slice(moviePage * 5, moviePage * 5 + 5).map(({film, index}) =>`<button class="film" data-do="select-film" data-id="${index}">${poster(index, "cover")}<span class="film-name"><strong>${e(film.name)}</strong><small>${film.rating} · ${film.time} min</small></span></button>`).join("")}</div>
  <div class="catalog-controls">${iconButton("Previous movies", "movie-page", "-1", "left", moviePage === 0)}<span aria-live="polite">${moviePage * 5 + 1}–${Math.min((moviePage + 1) * 5, found.length)} of ${found.length} movies</span>${iconButton("Next movies", "movie-page", "1", "chevron", moviePage === last)}</div>`;
}
function programmeResults() {
  if (browseGrid || movieQuery.trim()) return cardResults();
  const film = films[programmeMovie];
  return `<section class="programme-feature" aria-label="Featured movie"><div class="hero-copy">
    <strong class="feature-title" aria-live="polite">${e(film.name)}</strong>
    <span class="feature-meta">${film.rating} · ${film.time} min</span>
    <div class="actions">${button("Choose showtime", "select-film", programmeMovie, {kind: "primary", glyph: "ticket"})}</div>
    </div>${posterStage(programmeMovie, "programme")}</section>`;
}
function moviesView() {
  return saleHeading("Now showing", "Choose a film to see its dates and showtimes.")
  + progress() +`<section class="panel"><div class="programme-tools">${search("Search movies", "movie-search", movieQuery)}
    ${choice("Browse all movies", "toggle-grid", "", browseGrid, "film")}</div>
    <div id="film-results" class="programme-results">${programmeResults()}</div></section>`;
}
