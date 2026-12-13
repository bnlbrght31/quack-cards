// Table themes: pure CSS (no image files), keyed by shop item id. Card backs are CSS classes in
// style.css (.back-<friend>).
export const TABLE_CLASS: Record<string, string> = {
  'table-felt': 'theme-felt',
  'table-beach': 'theme-beach',
  'table-ship': 'theme-ship',
  'table-toys': 'theme-toys',
  'table-night': 'theme-night',
  'table-candy': 'theme-candy',
};

export const tableClass = (id: string): string => TABLE_CLASS[id] ?? 'theme-felt';
