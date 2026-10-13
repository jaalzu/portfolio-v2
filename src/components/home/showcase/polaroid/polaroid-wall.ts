/**
 * polaroid-wall.ts
 * Scroll horizontal con la rueda del mouse, con inercia y bucle sin saltos.
 * Se importa desde PolaroidWall.astro.
 */

function initPolaroidWall() {
  document.querySelectorAll<HTMLElement>("[data-pwall]").forEach((wall) => {
    if (wall.dataset.ready) return;
    wall.dataset.ready = "1";

    const stage = wall.querySelector<HTMLElement>(".pwall__stage")!;
    const track = wall.querySelector<HTMLElement>("[data-track]")!;
    const items = track.querySelectorAll(".pwall__item");
    const repeat = Number(wall.dataset.repeat) || 4;
    const per = items.length / repeat;

    let target = 0;
    let current = 0;
    let raf = 0;

    // ancho de un ciclo completo (un set de fotos)
    const cycle = () => {
      const first = items[0] as HTMLElement;
      const second = items[1] as HTMLElement | undefined;
      const step = second
        ? second.offsetLeft - first.offsetLeft
        : first.offsetWidth;
      return step * per;
    };

    const render = () => {
      const c = cycle();
      const x = ((current % c) + c) % c;
      track.style.transform = `translateX(${-x}px)`;
    };

    const loop = () => {
      current += (target - current) * 0.12;
      render();
      if (Math.abs(target - current) > 0.1) raf = requestAnimationFrame(loop);
      else raf = 0;
    };

    render();
    addEventListener("resize", render);

    // la rueda solo actúa con el mouse encima
    stage.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        target += e.deltaY + e.deltaX;
        if (!raf) raf = requestAnimationFrame(loop);
      },
      { passive: false },
    );
  });
}

initPolaroidWall();
document.addEventListener("astro:page-load", initPolaroidWall);
