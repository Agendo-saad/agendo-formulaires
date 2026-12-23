// Formulaires Agendo : chargement du lien personnel, sauvegarde automatique, envoi au robot.
(function () {
  const API = "https://vukexgjesgtoweahbgse.supabase.co/functions/v1/client-forms";
  const form = document.querySelector("form");
  const kind = form.dataset.form; // "demarrage" ou "contenu"
  const q = new URLSearchParams(location.search);
  const t = q.get("t") || "";
  const m = q.get("m") || "";
  const key = `agendo-${kind}-${t}-${m}`;
  const $ = (s) => document.querySelector(s);
  const errBox = $("#error");

  function showError(text) {
    errBox.textContent = text;
    errBox.classList.remove("hidden");
    errBox.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function collect() {
    const out = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === "checkbox" && el.dataset.bool !== undefined) out[el.name] = el.checked;
      else if (el.type === "checkbox") {
        out[el.name] = out[el.name] || [];
        if (el.checked) out[el.name].push(el.value);
      } else if (el.type === "radio") {
        if (el.checked) out[el.name] = el.value;
      } else if (el.type === "number") {
        if (el.value !== "") out[el.name] = Number(el.value);
      } else out[el.name] = el.value;
    }
    return out;
  }

  function fill(data) {
    if (!data) return;
    for (const el of form.elements) {
      if (!el.name || !(el.name in data)) continue;
      const v = data[el.name];
      if (el.type === "checkbox" && el.dataset.bool !== undefined) el.checked = !!v;
      else if (el.type === "checkbox") el.checked = Array.isArray(v) && v.includes(el.value);
      else if (el.type === "radio") el.checked = v === el.value;
      else if (v != null) el.value = v;
    }
  }

  // Lien d'invitation HeyReach (créé par le robot après le formulaire de démarrage)
  function showInvite(url, done) {
    if (!url || !/^https:\/\//.test(url)) return;
    const box = $("#invite-box");
    if (box) { $("#invite-link").href = url; box.classList.remove("hidden"); }
    if (done && $("#done-invite")) {
      $("#done-invite-link").href = url;
      $("#done-invite").classList.remove("hidden");
      $("#done-noinvite").classList.add("hidden");
    }
  }

  function filled(el) {
    if (el.type === "checkbox") return el.checked;
    if (el.type === "radio") return !!form.querySelector(`input[name="${el.name}"]:checked`);
    return el.value.trim() !== "";
  }

  function progress() {
    // Sans question obligatoire (posts du mois), la barre suit toutes les questions.
    let req = [...form.querySelectorAll("[required]")];
    if (!req.length) req = [...form.querySelectorAll("[name]")];
    const okCount = req.filter(filled).length;
    $(".progress i").style.width = (req.length ? Math.round((okCount / req.length) * 100) : 0) + "%";
  }

  let timer;
  form.addEventListener("input", () => {
    progress();
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(collect()));
        $("#saved").textContent = "Brouillon enregistré sur cet appareil";
      } catch (_) { /* navigation privée */ }
    }, 600);
  });

  // Photos du mois : réduites sur l'appareil du client, puis envoyées une par une dès qu'il les choisit.
  let uploading = 0;
  const photoInput = $("#photos");
  const photoMsg = (text) => { $("#photos-msg").textContent = text; };
  const postPhoto = (body) =>
    fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t, f: "photo", m, ...body }) })
      .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || "erreur"); return j; }));

  function showPhoto(id, url) {
    const fig = document.createElement("figure");
    const img = document.createElement("img");
    img.src = url;
    img.alt = "Photo envoyée";
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "×";
    del.setAttribute("aria-label", "Retirer cette photo");
    del.addEventListener("click", () => {
      del.disabled = true;
      postPhoto({ remove: id }).then(() => fig.remove()).catch(() => { del.disabled = false; photoMsg("La photo n'a pas pu être retirée. Réessayez."); });
    });
    fig.append(img, del);
    $("#photos-list").append(fig);
  }

  function shrink(file) {
    return new Promise((resolve, reject) => {
      const src = URL.createObjectURL(file);
      const img = new Image();
      img.onerror = () => { URL.revokeObjectURL(src); reject(new Error("photo illisible")); };
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(src);
        resolve(c.toDataURL("image/jpeg", 0.82));
      };
      img.src = src;
    });
  }

  if (photoInput) {
    photoInput.addEventListener("change", async () => {
      const files = [...photoInput.files];
      photoInput.value = "";
      if (q.has("apercu") || !files.length) return;
      const errors = [];
      uploading++;
      for (let i = 0; i < files.length; i++) {
        photoMsg(`Envoi de la photo ${i + 1} sur ${files.length}…`);
        try {
          const url = await shrink(files[i]);
          const { id } = await postPhoto({ data: url.split(",")[1] });
          showPhoto(id, url);
        } catch (e) {
          errors.push(/maximum/.test(e.message) ? e.message : `« ${files[i].name} » n'a pas pu être envoyée (essayez en JPEG ou PNG)`);
          if (/maximum/.test(e.message)) break;
        }
      }
      uploading--;
      const n = $("#photos-list").children.length;
      photoMsg([n ? `${n} photo${n > 1 ? "s" : ""} bien reçue${n > 1 ? "s" : ""}.` : "", ...errors].filter(Boolean).join(" "));
    });
  }

  // Mode aperçu (?apercu) : pour voir le formulaire sans lien client. Rien n'est envoyé.
  if (q.has("apercu")) {
    const note = document.createElement("div");
    note.className = "msg ok";
    note.textContent = "Mode aperçu : vous voyez le formulaire tel que vos clients le verront. Rien n'est envoyé.";
    errBox.before(note);
    document.querySelectorAll("[data-client]").forEach((el) => (el.textContent = "Votre entreprise"));
    document.querySelectorAll("[data-month]").forEach((el) => (el.textContent = "ce mois"));
    progress();
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      form.classList.add("hidden");
      $(".intro").classList.add("hidden");
      $("#done").classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }, true);
    return;
  }

  if (!/^[0-9a-f]{32}$/.test(t) || (kind === "contenu" && !/^20\d\d-(0[1-9]|1[0-2])$/.test(m))) {
    form.classList.add("hidden");
    showError("Ce lien n'est pas complet. Utilisez le lien exact reçu de la part d'Agendo, ou écrivez-nous.");
    return;
  }

  fetch(`${API}?t=${t}&f=${kind}${m ? `&m=${m}` : ""}`)
    .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
    .then(({ ok, j }) => {
      if (!ok) throw new Error(j.error || "lien invalide");
      document.querySelectorAll("[data-client]").forEach((el) => (el.textContent = j.client));
      if (j.prenom) document.querySelectorAll("[data-prenom]").forEach((el) => (el.textContent = " " + j.prenom));
      if (j.month) document.querySelectorAll("[data-month]").forEach((el) => (el.textContent = j.month));
      fill(j.prefill);
      fill(j.answers);
      if (photoInput) (j.photos || []).forEach((p) => showPhoto(p.id, p.url));
      showInvite(j.invite_url);
      if (q.get("bienvenue") === "1") {
        const note = document.createElement("div");
        note.className = "msg ok";
        note.textContent = "Merci, votre paiement est bien reçu ! Bienvenue chez Agendo. Remplissez ce formulaire pour que nous lancions votre prospection : gardez ce lien, il vous permet de revenir plus tard.";
        errBox.before(note);
      }
      try { fill(JSON.parse(localStorage.getItem(key) || "null")); } catch (_) { /* rien */ }
      progress();
    })
    .catch(() => {
      form.classList.add("hidden");
      showError("Ce lien ne fonctionne pas ou a expiré. Écrivez à Agendo pour en recevoir un nouveau.");
    });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    errBox.classList.add("hidden");
    const missing = [...form.querySelectorAll("[required]")].find((el) => !filled(el));
    if (missing) {
      missing.focus();
      showError("Il manque une réponse obligatoire (marquée d'un *).");
      return;
    }
    if (!form.querySelector("[required]") && ![...form.querySelectorAll("[name]")].some(filled) && !$("#photos-list figure")) {
      showError("Répondez à au moins une question : quelques lignes suffisent.");
      return;
    }
    if (uploading) {
      showError("Vos photos sont encore en cours d'envoi : attendez quelques secondes, puis réessayez.");
      return;
    }
    const btn = $("button.send");
    btn.disabled = true;
    btn.textContent = "Envoi en cours…";
    fetch(API, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ t, f: kind, m: m || undefined, answers: collect() }),
    })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok) throw new Error(j.error || "erreur");
        try { localStorage.removeItem(key); } catch (_) { /* rien */ }
        showInvite(j.invite_url, true);
        form.classList.add("hidden");
        $(".intro").classList.add("hidden");
        $("#done").classList.remove("hidden");
        $(".progress i").style.width = "100%";
        window.scrollTo({ top: 0, behavior: "smooth" });
      })
      .catch(() => {
        btn.disabled = false;
        btn.textContent = "Envoyer mes réponses";
        showError("L'envoi n'a pas marché. Vos réponses sont gardées sur cet appareil : réessayez dans un instant.");
      });
  });
})();
