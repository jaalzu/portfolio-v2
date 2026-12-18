/**
 * phone-feed.ts
 * Feed vertical dentro de un celular. Scroll libre con física real:
 * el contenido sigue al dedo 1:1, al soltar sigue con inercia y fricción.
 *  - Arriba: pared dura, no se estira (no aparece nada en blanco).
 *  - Abajo: se estira un poco (hasta MAX_BOTTOM) y vuelve con resorte.
 * Rueda del mouse y teclado con easing suave. Likes persistidos en Firebase.
 * Barra de estado: hora real del visitante + batería que se gasta con el tiempo.
 * Se importa desde PhoneFeed.astro.
 */

// ---- sensación (tocá acá) ----
const FRICTION = 3.4; // 1/s: más alto = la inercia se apaga antes
const MAX_FLING = 3200; // px/s: tope de velocidad al soltar
const MIN_V = 8; // px/s: por debajo de esto se considera quieto
const MAX_BOTTOM = 36; // px: máximo que se puede estirar pasado el final
const RUBBER_C = 0.85; // resistencia al estirar (más bajo = más duro)
const SPRING_K = 170; // rigidez del resorte que lo devuelve al final
const SPRING_C = 26; // amortiguación del resorte (~crítica)
const EDGE_DRAG = 12; // 1/s: freno extra mientras está pasado del final
const WHEEL_EASE = 0.18; // suavidad de rueda/teclado (0-1)
const THRESHOLD = 6; // px antes de considerar que es drag y no un tap
const DOUBLE_TAP = 300; // ms entre taps para contar como doble tap

// ---- batería (tocá acá) ----
const SEC_PER_PERCENT = 11; // segundos por cada 1% que se gasta (más alto = más lento)
const BATTERY_FLOOR = 0; // llega a 0% y se apaga
const BATTERY_LOW = 20; // a este % o menos se pone roja

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

// estiramiento con resistencia progresiva que nunca pasa de `d`
const stretch = (raw: number, d: number) =>
  (d * RUBBER_C * raw) / (RUBBER_C * raw + d);
const unstretch = (o: number, d: number) => {
  const x = Math.min(o, d - 0.01);
  return (x * d) / (RUBBER_C * (d - x));
};

// hora local del visitante, sin AM/PM (como el iPhone)
const clockFmt = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});
const clockText = () =>
  clockFmt
    .formatToParts(new Date())
    .filter((p) => p.type !== "dayPeriod")
    .map((p) => p.value)
    .join("")
    .trim();

// performance.now() arranca al cargar la página: recargar = batería al 100%
const batteryLevel = () =>
  clamp(
    100 - Math.floor(performance.now() / 1000 / SEC_PER_PERCENT),
    BATTERY_FLOOR,
    100,
  );

function initStatusBar(root: HTMLElement) {
  const timeEl = root.querySelector<HTMLElement>("[data-time]");
  const batEl = root.querySelector<HTMLElement>("[data-battery]");
  const deadEl = root.querySelector<HTMLElement>("[data-dead]");
  const restartBtn = root.querySelector<HTMLButtonElement>("[data-restart]");
  if (!timeEl && !batEl) return;

  restartBtn?.addEventListener("click", () => {
    window.location.reload();
  });

  const tick = () => {
    if (timeEl) {
      const t = clockText();
      if (timeEl.textContent !== t) timeEl.textContent = t;
    }
    if (batEl) {
      const lvl = batteryLevel();
      batEl.style.setProperty("--bat", (lvl / 100).toFixed(2));
      batEl.classList.toggle("is-low", lvl <= BATTERY_LOW);
      if (lvl <= 0) {
        root.classList.add("is-dead");
        if (deadEl) deadEl.hidden = false;
      }
    }
  };

  tick();
  const id = window.setInterval(() => {
    // si Astro cambió de página y el celu ya no está, apagamos el timer
    if (!root.isConnected) return clearInterval(id);
    tick();
  }, 1000);
}

function initPhoneFeed() {
  document.querySelectorAll<HTMLElement>("[data-pfeed]").forEach((root) => {
    if (root.dataset.ready) return;
    root.dataset.ready = "1";

    initStatusBar(root);

    const viewport = root.querySelector<HTMLElement>("[data-viewport]")!;
    const track = root.querySelector<HTMLElement>("[data-track]")!;
    const posts = [...track.querySelectorAll<HTMLElement>("[data-post]")];
    if (!posts.length) return;

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    let cur = 0; // desplazamiento actual (px hacia arriba)
    let vel = 0; // velocidad (px/s)
    let goal: number | null = null; // destino suave (rueda / teclado)
    let held = false; // dedo o mouse apoyado
    let raf = 0;
    let last = 0;

    const max = () => Math.max(0, track.scrollHeight - viewport.clientHeight);
    const postStep = () =>
      posts.length > 1
        ? posts[1].offsetTop - posts[0].offsetTop
        : posts[0].offsetHeight;

    // posición "cruda" del dedo <-> posición visible
    // (arriba: pared en 0; abajo: estiramiento limitado)
    const toVis = (raw: number) => {
      const m = max();
      if (raw < 0) return 0;
      if (raw > m) return m + stretch(raw - m, MAX_BOTTOM);
      return raw;
    };
    const toRaw = (vis: number) => {
      const m = max();
      if (vis > m) return m + unstretch(vis - m, MAX_BOTTOM);
      return Math.max(0, vis);
    };

    const render = () => {
      track.style.transform = `translate3d(0, ${-cur}px, 0)`;
    };

    // ---------- física ----------
    const loop = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
      last = now;
      const m = max();

      if (!held) {
        if (goal !== null) {
          // rueda / teclado: easing hacia el destino
          const k = reduce ? 1 : 1 - Math.pow(1 - WHEEL_EASE, dt * 60);
          cur += (goal - cur) * k;
          vel = 0;
          if (Math.abs(goal - cur) < 0.3) {
            cur = goal;
            goal = null;
          }
        } else {
          const over = cur > m ? cur - m : 0;

          if (over !== 0) {
            // pasado del final: resorte + freno
            vel *= Math.exp(-EDGE_DRAG * dt);
            vel += (-SPRING_K * over - SPRING_C * vel) * dt;
          } else {
            // inercia con fricción
            vel *= Math.exp(-FRICTION * dt);
          }

          cur += vel * dt;

          // arriba: pared dura, sin rebote
          if (cur < 0) {
            cur = 0;
            if (vel < 0) vel = 0;
          }
          // abajo: límite duro de estiramiento
          if (cur > m + MAX_BOTTOM) {
            cur = m + MAX_BOTTOM;
            vel = 0;
          }

          const stillOver = cur > m;
          if (!stillOver && Math.abs(vel) < MIN_V) vel = 0;
          if (stillOver && Math.abs(vel) < MIN_V && Math.abs(cur - m) < 0.3) {
            cur = m;
            vel = 0;
          }
        }
      }

      render();

      const busy = !held && (goal !== null || vel !== 0 || cur > max());
      if (busy) {
        raf = requestAnimationFrame(loop);
      } else {
        raf = 0;
        last = 0;
      }
    };
    const kick = () => {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(loop);
      }
    };

    // ---------- likes ----------
    const setLike = (post: HTMLElement, liked: boolean) => {
      const btn = post.querySelector<HTMLButtonElement>("[data-like]")!;
      const count = btn.querySelector<HTMLElement>("[data-count]")!;
      const base = Number(btn.dataset.likes) || 0;
      btn.classList.toggle("is-liked", liked);
      btn.setAttribute("aria-pressed", String(liked));
      count.textContent = String(base + (liked ? 1 : 0));
    };
    const likeOnce = async (post: HTMLElement) => {
      const postId = post.dataset.postId;
      const btn = post.querySelector<HTMLButtonElement>("[data-like]");
      if (!postId || !btn || btn.disabled || isLiked(post)) return;

      btn.disabled = true;
      // UI optimista: se actualiza sin esperar la red.
      setLike(post, true);
      try {
        const { likePost } = await import("@/lib/firebase");
        const added = await likePost(postId);
        if (added) {
          localStorage.setItem(`feed-liked:${postId}`, "1");
          return;
        }

        // Firebase ya tenía este voto registrado: mantenemos el estado liked.
        localStorage.setItem(`feed-liked:${postId}`, "1");
      } catch (error) {
        console.error("No se pudo registrar el like", error);
        // Rollback si la escritura falla.
        setLike(post, false);
        btn.disabled = false;
      }
    };
    const isLiked = (post: HTMLElement) =>
      post.querySelector("[data-like]")!.classList.contains("is-liked");

    const loadLikeCounts = async () => {
      try {
        const { getPostLikes } = await import("@/lib/firebase");
        await Promise.all(
          posts.map(async (post) => {
            const postId = post.dataset.postId;
            const btn = post.querySelector<HTMLButtonElement>("[data-like]");
            const count = btn?.querySelector<HTMLElement>("[data-count]");
            if (!postId || !btn || !count) return;
            const likes = await getPostLikes(postId);
            btn.dataset.likes = String(likes);
            count.textContent = String(likes);
          }),
        );
      } catch (error) {
        console.error("No se pudieron cargar los likes", error);
      }
    };

    posts.forEach((post) => {
      const postId = post.dataset.postId;
      if (postId && localStorage.getItem(`feed-liked:${postId}`) === "1") {
        setLike(post, true);
      }
    });
    void loadLikeCounts();

    root.addEventListener("click", (e) => {
      const btn = (e.target as Element).closest("[data-like]");
      if (!btn) return;
      const post = btn.closest<HTMLElement>("[data-post]")!;
      void likeOnce(post);
    });

    // ---------- drag ----------
    let pid = -1;
    let startY = 0;
    let startRaw = 0;
    let moved = false;
    let wasMoving = false;
    let samples: { t: number; y: number }[] = [];
    let lastTap = 0;
    let lastMedia: Element | null = null;

    viewport.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pid = e.pointerId;
      startY = e.clientY;
      startRaw = toRaw(cur);
      moved = false;
      // si estaba en movimiento, este toque solo lo frena (no cuenta como tap)
      wasMoving = Math.abs(vel) > 30 || goal !== null;
      held = true;
      vel = 0;
      goal = null;
      samples = [{ t: performance.now(), y: e.clientY }];
    });

    viewport.addEventListener("pointermove", (e) => {
      if (e.pointerId !== pid) return;
      const dy = e.clientY - startY;

      if (!moved) {
        if (Math.abs(dy) < THRESHOLD) return;
        moved = true;
        // capturamos recién acá, así los clicks normales (like) siguen andando
        viewport.setPointerCapture(pid);
        root.classList.add("is-dragging");
      }

      const now = performance.now();
      samples.push({ t: now, y: e.clientY });
      while (samples.length > 1 && now - samples[0].t > 100) samples.shift();

      // 1:1 con el dedo; arriba pared, abajo estiramiento con tope
      cur = toVis(startRaw - dy);
      render();
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = -1;
      held = false;

      if (!moved) {
        // fue un tap: ¿doble tap sobre la foto?
        if (!wasMoving) {
          const media = (e.target as Element).closest(".pfeed__media");
          if (media) {
            const now = Date.now();
            if (media === lastMedia && now - lastTap < DOUBLE_TAP) {
              const post = media.closest<HTMLElement>("[data-post]")!;
              void likeOnce(post);
              const burst = media.querySelector<HTMLElement>("[data-burst]")!;
              burst.classList.remove("is-on");
              void burst.offsetWidth; // reinicia la animación
              burst.classList.add("is-on");
              lastMedia = null;
            } else {
              lastMedia = media;
              lastTap = now;
            }
          }
        }
        kick(); // por si estaba pasado del final
        return;
      }

      root.classList.remove("is-dragging");

      // velocidad de la última ventana de movimiento
      const now = performance.now();
      const a = samples[0];
      const b = samples[samples.length - 1];
      vel = 0;
      if (samples.length > 1 && now - b.t < 80 && b.t > a.t) {
        vel = clamp(-(b.y - a.y) / ((b.t - a.t) / 1000), -MAX_FLING, MAX_FLING);
      }
      kick();
    };
    viewport.addEventListener("pointerup", release);
    viewport.addEventListener("pointercancel", release);

    // ---------- rueda (desktop) ----------
    // En los bordes deja pasar el scroll a la página.
    viewport.addEventListener(
      "wheel",
      (e) => {
        if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
        const m = max();
        const base = goal ?? cur;
        if ((e.deltaY < 0 && base <= 0) || (e.deltaY > 0 && base >= m)) return;
        e.preventDefault();
        goal = clamp(base + e.deltaY, 0, m);
        vel = 0;
        kick();
      },
      { passive: false },
    );

    // ---------- teclado ----------
    viewport.addEventListener("keydown", (e) => {
      const dir =
        e.key === "ArrowDown" || e.key === "PageDown"
          ? 1
          : e.key === "ArrowUp" || e.key === "PageUp"
            ? -1
            : 0;
      if (!dir) return;
      e.preventDefault();
      goal = clamp((goal ?? cur) + dir * postStep(), 0, max());
      vel = 0;
      kick();
    });

    addEventListener("resize", () => {
      cur = clamp(cur, 0, max());
      render();
    });

    render();
  });
}

initPhoneFeed();
document.addEventListener("astro:page-load", initPhoneFeed);
