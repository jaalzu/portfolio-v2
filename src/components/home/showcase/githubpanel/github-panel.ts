type Day = { count: number; date: string };

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const toDate = (s: string) => new Date(s + "T00:00:00");

const render = (graph: HTMLElement, months: HTMLElement, days: Day[]) => {
  const style = getComputedStyle(graph);
  const cell = parseFloat(style.getPropertyValue("--cell")) || 10;
  const gap = parseFloat(style.getPropertyValue("--gap")) || 4;
  const fit = Math.max(1, Math.floor((graph.clientWidth + gap) / (cell + gap)));

  // Agrupar en semanas (cada columna arranca en domingo)
  const weeks: Day[][] = [];
  days.forEach((day) => {
    if (toDate(day.date).getDay() === 0 || !weeks.length) weeks.push([]);
    weeks[weeks.length - 1].push(day);
  });

  // Solo las últimas N semanas que entran en el ancho disponible
  const visible = weeks.slice(-fit);
  const max = Math.max(...days.map((d) => d.count), 1);

  graph.style.setProperty("--github-columns", String(visible.length));
  months.style.setProperty("--github-columns", String(visible.length));

  graph.innerHTML = visible
    .map((week, i) => {
      const offset = toDate(week[0].date).getDay();
      return week
        .map((day, j) => {
          const level =
            day.count === 0 ? 0 : Math.min(4, Math.ceil((day.count / max) * 4));
          const row =
            i === 0 && j === 0 && offset
              ? ` grid-row-start:${offset + 1};`
              : "";
          return `<span class="github-day github-day--${level}" style="${row}" title="${day.count} contribuciones · ${day.date}"></span>`;
        })
        .join("");
    })
    .join("");

  // Meses: una etiqueta cuando cambia el mes, con separación mínima de 3 columnas
  let last = -10;
  let prevMonth = -1;
  months.innerHTML = visible
    .map((week, i) => {
      const m = toDate(week[0].date).getMonth();
      const show = m !== prevMonth && i - last >= 3;
      prevMonth = m;
      if (!show) return "";
      last = i;
      return `<span style="grid-column:${i + 1}">${MONTH_NAMES[m]}</span>`;
    })
    .join("");
};

const initGithubPanel = () => {
  document
    .querySelectorAll<HTMLElement>("[data-github-panel]")
    .forEach((panel) => {
      if (panel.dataset.ready) return;
      panel.dataset.ready = "1";
      const graph = panel.querySelector<HTMLElement>("[data-github-graph]");
      const months = panel.querySelector<HTMLElement>("[data-github-months]");
      if (!graph || !months) return;

      Promise.all([
        fetch("https://api.github.com/users/jaalzu").then((r) => r.json()),
        fetch("https://github-contributions-api.jogruber.de/v4/jaalzu?y=last")
          .then((r) => (r.ok ? r.json() : { contributions: [] }))
          .catch(() => ({ contributions: [] })),
        fetch(
          "https://api.github.com/users/jaalzu/events/public?per_page=100",
        ).then((r) => r.json()),
      ])
        .then(([user, activity, events]) => {
          let days: Day[] = Array.isArray(activity.contributions)
            ? activity.contributions
            : [];

          // Fallback: si el endpoint de contribuciones falla, usamos PushEvents públicos
          if (!days.length && Array.isArray(events)) {
            const byDate = new Map<string, number>();
            events
              .filter((event: { type: string }) => event.type === "PushEvent")
              .forEach(
                (event: {
                  created_at: string;
                  payload?: { commits?: unknown[] };
                }) => {
                  const date = event.created_at.slice(0, 10);
                  byDate.set(
                    date,
                    (byDate.get(date) ?? 0) +
                      (event.payload?.commits?.length ?? 1),
                  );
                },
              );
            days = Array.from({ length: 371 }, (_, i) => {
              const date = new Date();
              date.setDate(date.getDate() - (370 - i));
              const key = date.toISOString().slice(0, 10);
              return { date: key, count: byDate.get(key) ?? 0 };
            });
          }

          const recent = days.slice(-371);
          const draw = () => render(graph, months, recent);
          draw();
          new ResizeObserver(draw).observe(graph);

        if (user?.avatar_url) {
          panel.querySelector<HTMLImageElement>("[data-github-avatar]")!.src =
            user.avatar_url;
        }
        })
        .catch(() => {
          panel.querySelector<HTMLElement>(
            "[data-github-recent]",
          )!.textContent = "Ver actividad en GitHub ↗";
        });
    });
};

initGithubPanel();
document.addEventListener("astro:page-load", initGithubPanel);
