const root = document.documentElement;
const theme = document.querySelector('#theme');
function setTheme(dark) {
  root.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-pressed', String(dark));
}
setTheme(root.dataset.theme === 'dark');
theme.onclick = () => {
  setTheme(root.dataset.theme !== 'dark');
  try { localStorage.theme = root.dataset.theme; } catch {}
};

const dialog = document.querySelector('dialog');
const query = dialog.querySelector('input');
const results = [...dialog.querySelectorAll('a')];
query.oninput = () => {
  const term = query.value.trim().toLowerCase();
  for (const link of results) {
    link.hidden = !(link.textContent + ' ' + link.dataset.tags).toLowerCase().includes(term);
  }
  dialog.querySelector('p').hidden = results.some(link => !link.hidden);
};
function openSearch() {
  query.value = '';
  query.oninput();
  dialog.showModal();
  query.focus();
}
document.querySelector('#find')?.addEventListener('click', openSearch);
dialog.querySelector('button').onclick = () => dialog.close();
dialog.onclick = event => {
  if (event.target === dialog || event.target.closest('a')) dialog.close();
};
document.addEventListener('keydown', event => {
  if (results.length && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (dialog.open) dialog.close();
    else openSearch();
  }
  if (event.isComposing || !dialog.open || event.target !== query) return;
  const first = results.find(link => !link.hidden);
  if (event.key === 'Enter') first?.click();
  if (event.key === 'ArrowDown') first?.focus();
});
