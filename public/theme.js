const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
let theme = systemDark ? 'dark' : 'light';
try {
  const saved = localStorage.getItem('tradercal-theme');
  if (saved === 'dark' || saved === 'light') theme = saved;
} catch { /* Storage is optional. */ }
document.documentElement.dataset.theme = theme;
