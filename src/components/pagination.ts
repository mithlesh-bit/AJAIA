import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

/**
 * Page-by-page layout for the editor (visual only: the stored HTML never changes).
 *
 * The page is drawn as A4 sheets (CSS background). After every change we measure each
 * block (paragraphs, headings, and individual list items) and, when one would cross the
 * bottom of a page, insert an invisible spacer widget before it so it starts on the next
 * page, the way a word processor flows text. A block taller than a whole page is left to run.
 */

// A4 at 96 dpi
export const PAGE = {
  width: 794,
  height: 1123,
  marginY: 72,
  marginX: 76,
  gap: 28,
};
const CONTENT_H = PAGE.height - PAGE.marginY * 2;
const STRIDE = PAGE.height + PAGE.gap;

export const pageStride = STRIDE;

/** Screens wide enough for an A4 sheet get pages; phones stay pageless (like Docs' mobile app). */
export const PAGED_QUERY = "(min-width: 900px)";

interface Break {
  pos: number;
  height: number;
}

interface Options {
  /** Read on every measure, so the editor can switch between paged and pageless live. */
  isEnabled: () => boolean;
  onPageCount: (pages: number) => void;
}

const key = new PluginKey<Break[]>("pagination");

function spacer(height: number) {
  const el = document.createElement("div");
  el.className = "pm-page-break";
  el.style.height = `${height}px`;
  el.contentEditable = "false";
  el.setAttribute("aria-hidden", "true");
  return el;
}

/** Blocks we may move to the next page: top-level blocks, and list items one by one. */
function units(view: EditorView) {
  const out: { pos: number; el: HTMLElement; heading: boolean }[] = [];
  view.state.doc.forEach((node, offset) => {
    if (node.type.name === "bulletList" || node.type.name === "orderedList") {
      node.forEach((_child, childOffset) => {
        const pos = offset + 1 + childOffset;
        const el = view.nodeDOM(pos);
        if (el instanceof HTMLElement) out.push({ pos, el, heading: false });
      });
    } else {
      const el = view.nodeDOM(offset);
      if (el instanceof HTMLElement) out.push({ pos: offset, el, heading: node.type.name === "heading" });
    }
  });
  return out;
}

function computeBreaks(view: EditorView): { breaks: Break[]; pages: number } {
  const root = view.dom as HTMLElement;
  // Measure the *natural* layout: hide our spacers for one synchronous layout pass, read every
  // block's position, then restore them before the browser paints. Estimating positions around
  // live spacers instead is unstable (sibling margins change), and made breaks flicker.
  const spacers = Array.from(root.querySelectorAll<HTMLElement>(".pm-page-break"));
  spacers.forEach((el) => (el.style.display = "none"));
  const rootTop = root.getBoundingClientRect().top;
  const measured = units(view).map((u) => {
    const r = u.el.getBoundingClientRect();
    return { ...u, top: r.top - rootTop, height: r.height };
  });
  spacers.forEach((el) => (el.style.display = ""));

  const breaks: Break[] = [];
  let added = 0; // total spacer height inserted so far in this pass
  let page = 0;
  // The previous block, so a heading can move down together with the block after it.
  let prev: { pos: number; top: number; heading: boolean; page: number } | null = null;

  for (const { pos, heading, top: naturalTop, height } of measured) {
    let top = naturalTop + added;

    while (top >= page * STRIDE + CONTENT_H) page++;
    let start = page * STRIDE;

    if (top < start - 0.5) {
      // Sitting in the gap between two pages: move it to the top of the next one.
      breaks.push({ pos, height: start - top });
      added += start - top;
      top = start;
    } else if (top + height > start + CONTENT_H + 0.5 && height <= CONTENT_H && top > start + 0.5) {
      // Would cross the bottom edge and fits on a fresh page: start it on the next page.
      page++;
      const nextStart = page * STRIDE;
      if (prev?.heading && prev.page === page - 1 && prev.top > start + 0.5) {
        // Keep a heading with the text under it instead of leaving it alone at the page bottom.
        const shift = nextStart - prev.top;
        breaks.push({ pos: prev.pos, height: shift });
        added += shift;
        top += shift;
      } else {
        breaks.push({ pos, height: nextStart - top });
        added += nextStart - top;
        top = nextStart;
      }
      start = nextStart;
    }
    const bottom = top + height;
    while (bottom > page * STRIDE + CONTENT_H + 0.5) page++; // very tall block spills over
    prev = { pos, top, heading, page };
  }
  return { breaks, pages: Math.max(1, page + 1) };
}

const same = (a: Break[], b: Break[]) =>
  a.length === b.length && a.every((x, i) => x.pos === b[i].pos && Math.abs(x.height - b[i].height) < 1);

export const Pagination = Extension.create<Options>({
  name: "pagination",

  addOptions() {
    return { isEnabled: () => window.matchMedia(PAGED_QUERY).matches, onPageCount: () => {} };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      new Plugin<Break[]>({
        key,
        state: {
          init: () => [],
          apply(tr, value) {
            const meta = tr.getMeta(key) as Break[] | undefined;
            if (meta) return meta;
            if (!tr.docChanged) return value;
            return value.map((b) => ({ ...b, pos: tr.mapping.map(b.pos) }));
          },
        },
        props: {
          decorations(state: EditorState) {
            const breaks = key.getState(state) ?? [];
            if (!breaks.length) return DecorationSet.empty;
            return DecorationSet.create(
              state.doc,
              breaks.map((b) =>
                Decoration.widget(b.pos, () => spacer(b.height), {
                  side: -1,
                  ignoreSelection: true,
                  key: `pb-${b.pos}-${Math.round(b.height)}`,
                }),
              ),
            );
          },
        },
        view(view) {
          let frame = 0;
          const measure = () => {
            if (!view.dom.isConnected) return;
            const current = key.getState(view.state) ?? [];
            if (!options.isEnabled()) {
              if (current.length) view.dispatch(view.state.tr.setMeta(key, []));
              options.onPageCount(1);
              return;
            }
            const { breaks, pages } = computeBreaks(view);
            options.onPageCount(pages);
            if (!same(current, breaks)) view.dispatch(view.state.tr.setMeta(key, breaks).setMeta("addToHistory", false));
          };
          const schedule = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(measure);
          };
          const resize = new ResizeObserver(schedule);
          resize.observe(view.dom);
          window.addEventListener("resize", schedule);
          window.addEventListener("ajaia:repaginate", schedule);
          document.fonts?.ready.then(schedule);
          schedule();
          return {
            update(v, prev) {
              if (v.state.doc !== prev.doc) schedule();
            },
            destroy() {
              cancelAnimationFrame(frame);
              resize.disconnect();
              window.removeEventListener("resize", schedule);
              window.removeEventListener("ajaia:repaginate", schedule);
            },
          };
        },
      }),
    ];
  },
});
