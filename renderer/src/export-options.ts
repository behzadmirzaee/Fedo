export const EXPORT_THEMES = ['light', 'fedo', 'dark'] as const;
export const EXPORT_LAYOUTS = ['continuous', 'pages'] as const;

/** how a PDF or HTML export looks */
export interface ExportLook {
  layout: (typeof EXPORT_LAYOUTS)[number];
  theme: (typeof EXPORT_THEMES)[number];
}

/** what the settings say: a white sheet (default), the app's current theme, or Fedo's dark */
export const exportLook = (settings: { exportTheme?: string; pdfLayout?: string }): ExportLook => ({
  layout: EXPORT_LAYOUTS.find((x) => x === settings.pdfLayout) ?? 'continuous',
  theme: EXPORT_THEMES.find((x) => x === settings.exportTheme) ?? 'light',
});
