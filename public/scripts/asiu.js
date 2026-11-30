/* Grupo ASIU – interacciones de la landing */
(() => {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Reveal on scroll ---------- */
  const revealEls = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -60px 0px" },
    );
    revealEls.forEach((el) => {
      if (el.dataset.delay) el.style.setProperty("--delay", el.dataset.delay + "ms");
      io.observe(el);
    });
  } else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  }

  /* ---------- Contadores ---------- */
  const counters = document.querySelectorAll("[data-count]");
  const runCounter = (el) => {
    const target = parseFloat(el.dataset.count);
    const suffix = el.dataset.suffix || "";
    if (reduce) return (el.textContent = target + suffix);
    const dur = 1800;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min((now - start) / dur, 1);
      const eased = 1 - Math.pow(1 - p, 4);
      el.textContent = Math.round(target * eased) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const cio = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          runCounter(e.target);
          cio.unobserve(e.target);
        }
      }),
    { threshold: 0.6 },
  );
  counters.forEach((c) => cio.observe(c));

  /* ---------- Hero: red de nodos interactiva ---------- */
  const canvas = document.querySelector("[data-network]");
  if (canvas && !reduce) {
    const ctx = canvas.getContext("2d");
    let w, h, dpr, nodes = [];
    const mouse = { x: -9999, y: -9999 };
    const LINK = 140;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(Math.floor((w * h) / 14000), 110);
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        r: Math.random() * 1.6 + 0.6,
      }));
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      for (const n of nodes) {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > w) n.vx *= -1;
        if (n.y < 0 || n.y > h) n.vy *= -1;
        const dx = mouse.x - n.x, dy = mouse.y - n.y;
        const d = Math.hypot(dx, dy);
        if (d < 180) {
          n.x += dx * 0.004;
          n.y += dy * 0.004;
        }
      }
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < LINK) {
            ctx.strokeStyle = `rgba(47,111,237,${(1 - d / LINK) * 0.45})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
        const md = Math.hypot(a.x - mouse.x, a.y - mouse.y);
        if (md < 180) {
          ctx.strokeStyle = isLight
            ? `rgba(22,64,154,${(1 - md / 180) * 0.5})`
            : `rgba(255,255,255,${(1 - md / 180) * 0.5})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }
        ctx.fillStyle = isLight
          ? (md < 180 ? "#16409A" : "rgba(47,111,237,0.75)")
          : (md < 180 ? "#ffffff" : "rgba(120,160,255,0.9)");
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };

    let raf;
    resize();
    draw();
    window.addEventListener("resize", resize);
    const host = canvas.parentElement;
    host.addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
    });
    host.addEventListener("pointerleave", () => {
      mouse.x = mouse.y = -9999;
    });
    // pausa cuando el hero no está visible
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        if (!raf) draw();
      } else {
        cancelAnimationFrame(raf);
        raf = null;
      }
    }).observe(canvas);
  }

  /* ---------- Órbita: inclinación 3D con el mouse ---------- */
  const orbit = document.querySelector("[data-tilt]");
  if (orbit && !reduce && window.matchMedia("(pointer:fine)").matches) {
    const host = orbit.closest("section");
    host.addEventListener("pointermove", (e) => {
      const r = host.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      orbit.style.transform = `perspective(1000px) rotateY(${x * 14}deg) rotateX(${-y * 14}deg)`;
    });
    host.addEventListener("pointerleave", () => (orbit.style.transform = ""));
  }

  /* ---------- Spotlight en tarjetas ---------- */
  document.querySelectorAll(".asiu-spot").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", e.clientX - r.left + "px");
      card.style.setProperty("--my", e.clientY - r.top + "px");
    });
  });

  /* ---------- Carrusel ---------- */
  document.querySelectorAll("[data-carousel]").forEach((root) => {
    const track = root.querySelector("[data-carousel-track]");
    const slides = [...track.children];
    const prev = root.querySelector("[data-carousel-prev]");
    const next = root.querySelector("[data-carousel-next]");
    const dotsWrap = root.querySelector("[data-carousel-dots]");
    const bar = root.querySelector("[data-carousel-progress]");
    const interval = parseInt(root.dataset.autoplay || "4500", 10);

    const step = () => slides[0].getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || 20);
    const pages = () => Math.max(1, Math.ceil((track.scrollWidth - track.clientWidth) / step()) + 1);
    const current = () => Math.round(track.scrollLeft / step());
    const goTo = (i) => {
      const n = pages();
      const idx = ((i % n) + n) % n;
      track.scrollTo({ left: idx * step(), behavior: "smooth" });
    };

    const buildDots = () => {
      if (!dotsWrap) return;
      dotsWrap.innerHTML = "";
      for (let i = 0; i < pages(); i++) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "asiu-dot";
        b.setAttribute("aria-label", `Ir al grupo ${i + 1}`);
        b.addEventListener("click", () => {
          goTo(i);
          restart();
        });
        dotsWrap.appendChild(b);
      }
      update();
    };
    const update = () => {
      const c = current();
      dotsWrap?.querySelectorAll(".asiu-dot").forEach((d, i) => d.classList.toggle("is-active", i === c));
      if (bar) {
        const max = track.scrollWidth - track.clientWidth;
        bar.style.width = max > 0 ? (track.scrollLeft / max) * 100 + "%" : "100%";
      }
    };

    prev?.addEventListener("click", () => { goTo(current() - 1); restart(); });
    next?.addEventListener("click", () => { goTo(current() + 1); restart(); });
    track.addEventListener("scroll", () => requestAnimationFrame(update), { passive: true });
    root.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { goTo(current() + 1); restart(); }
      if (e.key === "ArrowLeft") { goTo(current() - 1); restart(); }
    });

    // arrastre con mouse
    let down = false, startX = 0, startLeft = 0, moved = false;
    track.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse") return;
      down = true; moved = false;
      startX = e.clientX;
      startLeft = track.scrollLeft;
    });
    window.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 5) { moved = true; track.classList.add("is-dragging"); }
      track.scrollLeft = startLeft - dx;
    });
    window.addEventListener("pointerup", () => {
      if (!down) return;
      down = false;
      track.classList.remove("is-dragging");
      if (moved) { goTo(current()); restart(); }
    });

    // autoplay
    let timer;
    const play = () => { if (!reduce) timer = setInterval(() => goTo(current() + 1), interval); };
    const stop = () => clearInterval(timer);
    const restart = () => { stop(); play(); };
    root.addEventListener("mouseenter", stop);
    root.addEventListener("mouseleave", play);
    root.addEventListener("focusin", stop);
    root.addEventListener("focusout", play);

    buildDots();
    play();
    window.addEventListener("resize", buildDots);
  });

  /* ---------- Tabs de sectores ---------- */
  document.querySelectorAll("[data-tabs]").forEach((root) => {
    const tabs = [...root.querySelectorAll("[data-tab]")];
    const panels = [...root.querySelectorAll("[data-panel]")];
    const time = parseInt(root.dataset.tabs || "6000", 10);
    root.style.setProperty("--tab-time", time + "ms");
    let i = 0, timer;
    const show = (n) => {
      i = (n + tabs.length) % tabs.length;
      tabs.forEach((t, k) => {
        t.classList.toggle("is-active", k === i);
        t.setAttribute("aria-selected", k === i);
        // reiniciar barra
        const bar = t.querySelector(".asiu-tab-bar");
        if (bar) { bar.style.animation = "none"; bar.offsetHeight; bar.style.animation = ""; }
      });
      panels.forEach((p, k) => p.classList.toggle("is-active", k === i));
    };
    const play = () => { if (!reduce) timer = setInterval(() => show(i + 1), time); };
    const stop = () => clearInterval(timer);
    tabs.forEach((t, k) => t.addEventListener("click", () => { show(k); stop(); play(); }));
    root.addEventListener("mouseenter", () => { stop(); root.classList.add("is-paused"); });
    root.addEventListener("mouseleave", () => { root.classList.remove("is-paused"); play(); });
    show(0);
    play();
  });

  /* ---------- Timeline con progreso ---------- */
  const tl = document.querySelector("[data-timeline]");
  if (tl) {
    const line = tl.querySelector(".asiu-timeline-line");
    const onScroll = () => {
      const r = tl.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = Math.min(Math.max((vh * 0.6 - r.top) / r.height, 0), 1);
      line.style.setProperty("--progress", p * 100 + "%");
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ---------- Slider de productos ---------- */
  document.querySelectorAll("[data-slider]").forEach((root) => {
    const slides = [...root.querySelectorAll("[data-slide]")];
    const thumbs = [...root.querySelectorAll("[data-slide-thumb]")];
    const time = 10000; // 10 s por diapositiva
    root.style.setProperty("--slide-time", time + "ms");
    let i = 0, timer, userControl = false;
    const show = (n, dir = 1) => {
      i = (n + slides.length) % slides.length;
      slides.forEach((s, k) => {
        s.classList.toggle("is-active", k === i);
        s.classList.toggle("from-left", k === i && dir < 0);
        s.setAttribute("aria-hidden", k !== i);
      });
      thumbs.forEach((t, k) => {
        t.classList.toggle("is-active", k === i);
        const bar = t.querySelector(".asiu-thumb-bar");
        if (bar) { bar.style.animation = "none"; bar.offsetHeight; bar.style.animation = ""; }
      });
    };
    // Autoplay lento; se detiene por completo cuando el usuario toma el control
    const play = () => { stop(); if (!reduce && !userControl) timer = setInterval(() => show(i + 1), time); };
    const stop = () => clearInterval(timer);
    const restart = () => {
      userControl = true;
      root.classList.add("is-manual");
      stop();
    };
    thumbs.forEach((t, k) => t.addEventListener("click", () => { show(k, k < i ? -1 : 1); restart(); }));
    root.querySelector("[data-slide-prev]")?.addEventListener("click", () => { show(i - 1, -1); restart(); });
    root.querySelector("[data-slide-next]")?.addEventListener("click", () => { show(i + 1); restart(); });
    root.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { show(i + 1); restart(); }
      if (e.key === "ArrowLeft") { show(i - 1, -1); restart(); }
    });
    root.addEventListener("mouseenter", () => { stop(); root.classList.add("is-paused"); });
    root.addEventListener("mouseleave", () => { root.classList.remove("is-paused"); play(); });
    // swipe / arrastre
    let x0 = null;
    root.addEventListener("pointerdown", (e) => { if (!e.target.closest("a,button")) x0 = e.clientX; });
    root.addEventListener("pointerup", (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) { dx < 0 ? show(i + 1) : show(i - 1, -1); restart(); }
    });
    show(0);
    // empieza a avanzar solo cuando el slider es visible en pantalla
    new IntersectionObserver(([e]) => (e.isIntersecting ? play() : stop()), { threshold: 0.5 }).observe(root);
  });

  /* ---------- Botón volver arriba ---------- */
  const top = document.querySelector("[data-to-top]");
  if (top) {
    window.addEventListener("scroll", () => top.classList.toggle("is-visible", window.scrollY > 700), { passive: true });
    top.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  }
})();
