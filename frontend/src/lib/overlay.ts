export const OVERLAY_WIDGETS = ['team', 'graveyard', 'badges', 'counters', 'attempt'] as const;
export type OverlayWidget = (typeof OVERLAY_WIDGETS)[number];

export const OVERLAY_LAYOUTS = ['row', 'column'] as const;
export type OverlayLayout = (typeof OVERLAY_LAYOUTS)[number];

export type OverlaySettings = {
  attempt: number | null;
  best: number | null;
};

export type OverlayView = {
  widgets: OverlayWidget[];
  layout: OverlayLayout;
  scale: number;
};

export const DEFAULT_OVERLAY_VIEW: OverlayView = {
  widgets: [...OVERLAY_WIDGETS],
  layout: 'row',
  scale: 1,
};

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function param(params: Params, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const v = params[key];
  return Array.isArray(v) ? v[0] : v;
}

export function parseOverlayView(params: Params): OverlayView {
  const w = param(params, 'w');
  const widgets = w
    ? [...new Set(w.split(',').filter((x): x is OverlayWidget => (OVERLAY_WIDGETS as readonly string[]).includes(x)))]
    : DEFAULT_OVERLAY_VIEW.widgets;
  const layoutRaw = param(params, 'layout');
  const layout = (OVERLAY_LAYOUTS as readonly string[]).includes(layoutRaw ?? '') ? (layoutRaw as OverlayLayout) : 'row';
  const scaleRaw = Number(param(params, 'scale'));
  const scale = Number.isFinite(scaleRaw) && scaleRaw >= 50 && scaleRaw <= 300 ? Math.round(scaleRaw) / 100 : 1;
  return {
    widgets: widgets.length > 0 ? widgets : DEFAULT_OVERLAY_VIEW.widgets,
    layout,
    scale,
  };
}

export function overlayQuery(view: OverlayView): string {
  const q = new URLSearchParams();
  const all = view.widgets.length === OVERLAY_WIDGETS.length && OVERLAY_WIDGETS.every((w) => view.widgets.includes(w));
  if (!all) q.set('w', view.widgets.join(','));
  if (view.layout !== 'row') q.set('layout', view.layout);
  if (view.scale !== 1) q.set('scale', String(Math.round(view.scale * 100)));
  const s = q.toString().replace(/%2C/g, ',');
  return s ? `?${s}` : '';
}
