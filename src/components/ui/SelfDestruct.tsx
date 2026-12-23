import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import type { Body } from "planck";
import SwapText from "./SwapText";
import "../home/showcase/component-card.css";
import "./self-destruct.css";

// Bloques completos (su caja SÍ es el contenido)
const BLOCKS = [
  ".hero-card",
  ".projects-grid",
  ".link-card",
  ".cc",
  ".last-update",
  ".playground-divider",
  ".commit-strip",
  ".section__title-divider",
];

// Textos que se parten en palabras
const TEXTS = [
  ".hero__title",
  ".hero-identity__name",
  ".about__text",
  ".section__title-text",
];

// Contenedores de los que cae cada hijo visible por separado
const CONTAINERS = [".top-bar__actions"];

// ---- sensación (tocá acá) ----
const PPM = 50; // píxeles por metro
const GRAVITY = 28; // más alto = más pesado
const FRICTION = 0.7;
const DENSITY = 1;
const STEP = 1 / 60;
const PRESS_MS = 1500; // lo que tarda en hundirse; igual al 1.5s del CSS
const TOLD_MS = 2000; // cuándo cambia el texto a "¡Te lo dije!"

type Phase = "idle" | "fallen";
type Part = { x: number; y: number; w: number; h: number };
type Piece = {
  el: HTMLElement;
  cx: number;
  cy: number;
  hw: number;
  hh: number;
  radius: number;
  circle: boolean;
  parts?: Part[];
  body: Body | null;
};

// hijos con caja real (atraviesa display:contents, como astro-island)
function expand(el: Element, out: HTMLElement[]) {
  [...el.children].forEach((c) => {
    const r = c.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) out.push(c as HTMLElement);
    else expand(c, out);
  });
}

// parte los textos visibles en <span class="fall-word"> (reversible)
function splitWords(
  root: HTMLElement,
  words: HTMLElement[],
  undo: (() => void)[],
) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  nodes.forEach((t) => {
    const p = t.parentElement;
    if (!p || !t.nodeValue || !t.nodeValue.trim()) return;
    if (!p.getClientRects().length) return; // idioma oculto
    const made: Node[] = [];
    const frag = document.createDocumentFragment();
    t.nodeValue.split(/(\s+)/).forEach((part) => {
      if (!part) return;
      let n: Node;
      if (/^\s+$/.test(part)) n = document.createTextNode(part);
      else {
        const s = document.createElement("span");
        s.className = "fall-word";
        s.textContent = part;
        words.push(s);
        n = s;
      }
      frag.appendChild(n);
      made.push(n);
    });
    t.replaceWith(frag);
    undo.push(() => {
      made[0]?.before(t);
      made.forEach((n) => n.remove());
    });
  });
}

// caja de colisión: la del elemento, o la unión de sus hijos (data-fall-hitbox)
function hitbox(el: HTMLElement, sx: number, sy: number) {
  const sel = el.dataset.fallHitbox;
  let l = Infinity,
    t = Infinity,
    r = -Infinity,
    b = -Infinity;
  if (sel) {
    el.querySelectorAll(sel).forEach((n) => {
      const q = n.getBoundingClientRect();
      if (!q.width || !q.height) return;
      l = Math.min(l, q.left);
      t = Math.min(t, q.top);
      r = Math.max(r, q.right);
      b = Math.max(b, q.bottom);
    });
  }
  if (!isFinite(l)) {
    const q = el.getBoundingClientRect();
    l = q.left;
    t = q.top;
    r = q.right;
    b = q.bottom;
  }
  return { w: r - l, h: b - t, cx: (l + r) / 2 + sx, cy: (t + b) / 2 + sy };
}

// silueta aproximada: franjas horizontales con el rango x de los caracteres
function hullParts(
  el: HTMLElement,
  sx: number,
  sy: number,
  cx: number,
  cy: number,
): Part[] | undefined {
  const sel = el.dataset.fallHull;
  if (!sel) return undefined;
  const rects = [...el.querySelectorAll(sel)]
    .map((n) => n.getBoundingClientRect())
    .filter((q) => q.width > 0 && q.height > 0);
  if (!rects.length) return undefined;

  const top = Math.min(...rects.map((q) => q.top));
  const bottom = Math.max(...rects.map((q) => q.bottom));
  const N = 18;
  const bandH = (bottom - top) / N;
  const bands = Array.from({ length: N }, () => ({
    l: Infinity,
    r: -Infinity,
  }));

  rects.forEach((q) => {
    const i = Math.min(
      N - 1,
      Math.max(0, Math.floor(((q.top + q.bottom) / 2 - top) / bandH)),
    );
    bands[i].l = Math.min(bands[i].l, q.left);
    bands[i].r = Math.max(bands[i].r, q.right);
  });

  return bands
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => isFinite(b.l))
    .map(({ b, i }) => ({
      x: (b.l + b.r) / 2 + sx - cx,
      y: top + (i + 0.5) * bandH + sy - cy,
      w: b.r - b.l,
      h: bandH,
    }));
}

export default function SelfDestruct() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [mounted, setMounted] = useState(false);
  const [told, setTold] = useState(false);
  const [showRebuild, setShowRebuild] = useState(false);
  const phaseRef = useRef<Phase>("idle");
  const stop = useRef<null | (() => Piece[])>(null);
  const piecesRef = useRef<Piece[]>([]);
  const undoRef = useRef<(() => void)[]>([]);
  const firedRef = useRef(false);
  const holdTimer = useRef<number>(0);
  const toldTimer = useRef<number>(0);

  useEffect(() => setMounted(true), []);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const reset = () => {
    piecesRef.current.forEach(({ el }) => {
      el.style.translate = "";
      el.style.rotate = "";
      el.style.transformOrigin = "";
      el.style.zIndex = "";
    });
    undoRef.current.forEach((fn) => fn()); // des-parte las palabras
    undoRef.current = [];
    document.body.style.height = "";
    document.documentElement.classList.remove("is-fallen", "is-dragging");
    piecesRef.current = [];
  };

  async function destroy() {
    if (phaseRef.current !== "idle") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      firedRef.current = false;
      clearTimeout(toldTimer.current);
      setTold(false);
      return;
    }

    const root = document.documentElement;
    root.classList.add("no-home-intro"); // la intro ya no se repite
    const sx = scrollX;
    const sy = scrollY;
    const docW = root.clientWidth;
    const docH = root.scrollHeight;

    // suelo: el ground del footer (fijo, no cae)
    const ground = document.querySelector<HTMLElement>("[data-ground]");
    const floorY = ground ? ground.getBoundingClientRect().top + sy : docH;

    // 1. partir textos en palabras
    const words: HTMLElement[] = [];
    document
      .querySelectorAll<HTMLElement>(TEXTS.join(","))
      .forEach((n) => splitWords(n, words, undoRef.current));

    // 2. bloques y controles sueltos
    const blocks = [
      ...document.querySelectorAll<HTMLElement>(BLOCKS.join(",")),
    ].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const loose: HTMLElement[] = [];
    document
      .querySelectorAll(CONTAINERS.join(","))
      .forEach((c) => expand(c, loose));

    const keep = blocks.filter(
      (el) => !blocks.some((o) => o !== el && o.contains(el)),
    );
    const els = [...words, ...keep, ...loose];

    // 3. medir TODO antes de tocar nada
    const pieces: Piece[] = els.map((el) => {
      const hb = hitbox(el, sx, sy);
      const er = el.getBoundingClientRect();
      const ox = hb.cx - (er.left + sx);
      const oy = hb.cy - (er.top + sy);
      el.style.animation = "none";
      el.style.opacity = "1";
      el.style.transformOrigin = `${ox}px ${oy}px`;
      return {
        el,
        cx: hb.cx,
        cy: hb.cy,
        hw: Math.max(2, Math.min(hb.w, docW) * 0.96) / 2,
        hh: Math.max(3, hb.h * 0.96) / 2,
        radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
        circle: el.dataset.fallShape === "circle",
        parts: hullParts(el, sx, sy, hb.cx, hb.cy),
        body: null,
      };
    });
    piecesRef.current = pieces;

    const { World, Vec2, Box, Circle, Polygon, MouseJoint } =
      await import("planck");

    // fija la altura: lo que sobresalga se recorta y no agranda el scroll
    document.body.style.height = `${document.body.getBoundingClientRect().height}px`;
    root.classList.add("is-fallen");

    const world = new World({ gravity: new Vec2(0, GRAVITY) });
    const m = (px: number) => px / PPM;

    // suelo, techo y paredes (estáticos)
    const T = 600;
    const statics = world.createBody();
    statics.createFixture(
      new Box(
        m(docW * 1.5),
        m(T / 2),
        new Vec2(m(docW / 2), m(floorY + T / 2)),
        0,
      ),
      { friction: 1 },
    );
    statics.createFixture(
      new Box(m(T / 2), m(floorY * 2), new Vec2(m(-T / 2), m(floorY / 2)), 0),
      { friction: 0.2 },
    );
    statics.createFixture(
      new Box(
        m(docW * 1.5),
        m(T / 2),
        new Vec2(m(docW / 2), m(-T / 2 - docH)),
        0,
      ),
      { friction: 0.2 },
    );
    statics.createFixture(
      new Box(
        m(T / 2),
        m(floorY * 2),
        new Vec2(m(docW + T / 2), m(floorY / 2)),
        0,
      ),
      { friction: 0.2 },
    );

    // forma de cada pieza: círculo, rectángulo o rectángulo con esquinas cortadas
    const makeShape = (p: Piece) => {
      const hw = m(p.hw);
      const hh = m(p.hh);
      if (p.circle) return new Circle(Math.min(hw, hh));
      const c = Math.min(m(p.radius) * 0.6, hw - 0.01, hh - 0.01);
      if (c < 0.02) return new Box(hw, hh);
      return new Polygon([
        new Vec2(-hw + c, -hh),
        new Vec2(hw - c, -hh),
        new Vec2(hw, -hh + c),
        new Vec2(hw, hh - c),
        new Vec2(hw - c, hh),
        new Vec2(-hw + c, hh),
        new Vec2(-hw, hh - c),
        new Vec2(-hw, -hh + c),
      ]);
    };

    const byEl = new Map<HTMLElement, Piece>();
    const timers: number[] = [];

    // se sueltan de abajo hacia arriba, escalonadas
    pieces.forEach((p) => {
      const delay = ((docH - p.cy) / docH) * 1100;
      timers.push(
        window.setTimeout(() => {
          const body = world.createBody({
            type: "dynamic",
            position: new Vec2(m(p.cx), m(p.cy)),
            linearDamping: 0.05,
            angularDamping: 0.5,
          });
          const fx = { density: DENSITY, friction: FRICTION, restitution: 0 };
          if (p.parts) {
            p.parts.forEach((q) =>
              body.createFixture(
                new Box(m(q.w / 2), m(q.h / 2), new Vec2(m(q.x), m(q.y)), 0),
                fx,
              ),
            );
          } else {
            body.createFixture(makeShape(p), fx);
          }
          body.setLinearVelocity(new Vec2((Math.random() - 0.5) * 2, 0));
          body.setAngularVelocity((Math.random() - 0.5) * 1.2);
          p.body = body;
          byEl.set(p.el, p);
        }, delay),
      );
    });

    // ---- arrastrar (diferido: solo si movés más de 6px) ----
    let joint: InstanceType<typeof MouseJoint> | null = null;
    let held: Piece | null = null;
    let cand: Piece | null = null;
    let moved = false;
    let startX = 0;
    let startY = 0;

    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest?.(".fall-rebuild")) return;
      let n = e.target as HTMLElement | null;
      let found: Piece | undefined;
      while (n && !(found = byEl.get(n))) n = n.parentElement;
      cand = found?.body ? found : null;
      moved = false;
      startX = e.pageX;
      startY = e.pageY;
    };

    const startDrag = (e: PointerEvent) => {
      if (!cand?.body) return;
      held = cand;
      held.el.style.zIndex = "10";
      root.classList.add("is-dragging");
      const body = held.body!;
      body.setAwake(true);
      joint = world.createJoint(
        new MouseJoint(
          {
            maxForce: 600 * body.getMass(),
            frequencyHz: 5,
            dampingRatio: 0.9,
          },
          statics,
          body,
          new Vec2(m(e.pageX), m(e.pageY)),
        ),
      ) as InstanceType<typeof MouseJoint>;
    };

    const move = (e: PointerEvent) => {
      if (
        !joint &&
        cand &&
        Math.hypot(e.pageX - startX, e.pageY - startY) > 6
      ) {
        moved = true;
        startDrag(e);
      }
      if (joint && held?.body) {
        held.body.setAwake(true);
        const tx = Math.min(Math.max(e.pageX, 0), docW);
        const ty = Math.min(Math.max(e.pageY, 0), floorY);
        joint.setTarget(new Vec2(m(tx), m(ty)));
      }
    };

    const up = () => {
      if (joint) world.destroyJoint(joint);
      if (held?.body) {
        const v = held.body.getLinearVelocity();
        held.body.setLinearVelocity(new Vec2(v.x * 0.5, v.y * 0.5));
        held.body.setAngularVelocity(held.body.getAngularVelocity() * 0.3);
        held.el.style.zIndex = "";
      }
      joint = null;
      held = null;
      cand = null;
      root.classList.remove("is-dragging");
    };

    const click = (e: MouseEvent) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    };

    addEventListener("click", click, true);
    addEventListener("pointerdown", down);
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);

    // ---- loop con paso fijo ----
    let acc = 0;
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      acc += Math.min((now - last) / 1000, 0.05);
      last = now;
      while (acc >= STEP) {
        world.step(STEP, 10, 6);
        acc -= STEP;
      }
      pieces.forEach((p) => {
        if (!p.body) return;
        const pos = p.body.getPosition();
        p.el.style.translate = `${pos.x * PPM - p.cx}px ${pos.y * PPM - p.cy}px`;
        p.el.style.rotate = `${p.body.getAngle()}rad`;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    stop.current = () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      removeEventListener("click", click, true);
      removeEventListener("pointerdown", down);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      root.classList.remove("is-dragging");
      return pieces;
    };

    go("fallen");
    setShowRebuild(true);
  }

  function rebuild() {
    if (phaseRef.current !== "fallen" || !stop.current) return;
    setShowRebuild(false);
    const pieces = stop.current();
    stop.current = null;

    const tl = gsap.timeline({
      onComplete: () => {
        reset();
        go("idle");
        firedRef.current = false;
        clearTimeout(toldTimer.current);
        setTold(false);
      },
    });

    pieces.forEach((p, i) => {
      if (!p.body) return;
      const pos = p.body.getPosition();
      const s = {
        x: pos.x * PPM - p.cx,
        y: pos.y * PPM - p.cy,
        a: p.body.getAngle(),
      };
      tl.to(
        s,
        {
          x: 0,
          y: 0,
          a: 0,
          duration: 1,
          ease: "power3.inOut",
          onUpdate: () => {
            p.el.style.translate = `${s.x}px ${s.y}px`;
            p.el.style.rotate = `${s.a}rad`;
          },
        },
        Math.min(i * 0.006, 0.8),
      );
    });
  }

  // ---- botón: un click, explota al instante ----
  const press = () => {
    if (phaseRef.current !== "idle" || firedRef.current) return;
    firedRef.current = true;
    // el "I told you" aparece 1s más tarde
    clearTimeout(toldTimer.current);
    toldTimer.current = window.setTimeout(() => setTold(true), 1000);
    destroy();
  };

  useEffect(
    () => () => {
      clearTimeout(holdTimer.current);
      clearTimeout(toldTimer.current);
      stop.current?.();
      stop.current = null;
      reset();
    },
    [],
  );

  const fallen = phase === "fallen";

  return (
    <>
      <div className="cc__stage">
        <div className="bigred-wrap">
          <button
            type="button"
            className="big-red"
            aria-label="Don't push the button"
            onClick={press}
          />
        </div>
      </div>

      <div className="cc__footer bigred-label">
        <SwapText
          index={told ? 1 : 0}
          items={[
            <>
              <span className="lang-es">No presionar</span>
              <span className="lang-en">Don't push</span>
            </>,
            <>
              <span className="lang-es">¡Te lo dije!</span>
              <span className="lang-en">I told you!!</span>
            </>,
          ]}
        />
      </div>

      {mounted &&
        createPortal(
          <button
            type="button"
            className={`fall-rebuild${showRebuild ? " is-visible" : ""}`}
            onClick={rebuild}
            aria-hidden={!showRebuild}
            tabIndex={showRebuild ? 0 : -1}
          >
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
            </svg>
            <span className="lang-es">Reconstruir</span>
            <span className="lang-en">Rebuild</span>
          </button>,
          document.body,
        )}
    </>
  );
}
