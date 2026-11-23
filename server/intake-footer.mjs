export function addIntakeLinks(html) {
  return html.replace('<body', '<body data-intake-enabled')
    .replace('</body>', '<noscript><a href="/submit/">Добавить видео</a></noscript></body>');
}
