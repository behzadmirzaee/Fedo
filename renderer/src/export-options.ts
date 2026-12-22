export const EXPORT_THEMES = ['light', 'fedo', 'dark'] as const;
export const EXPORT_LAYOUTS = ['continuous', 'pages'] as const;

/** how a PDF or HTML export looks */
export interface ExportLook {
  layout: (typeof EXPORT_LAYOUTS)[number];
  theme: (typeof EXPORT_THEMES)[number];
}
