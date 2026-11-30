(() => {
  'use strict';

  const menu = document.querySelector('.game-menu');
  const summary = menu.querySelector('summary');
  const nav = menu.querySelector('nav');
  const arena = document.getElementById('skirmish-arena');
  const query = new URLSearchParams(location.search);
  const training = query.get('training');
  const groups = [
    ['战斗', [
      ['cavalry', '铁骑破阵', './index.html'],
      ['battle', '2v2 武将战', './skirmish.html'],
      ['raid', '苇渡破阵', './skirmish.html?level=ford'],
      ['frontier', '四军争关', './skirmish.html?level=frontier'],
    ]],
    ['训练', [
      ['dummy', '木桩练习', './skirmish.html?training=dummy'],
      ['duel', '1v1 对练', './skirmish.html?training=duel'],
      ['commander', '白袍小将练习', './skirmish.html?training=commander'],
    ]],
  ];

  let current = 'cavalry';
  if (arena) {
    current = ['dummy', 'duel', 'commander'].includes(training) ? training : 'battle';
    if (query.get('level') === 'ford') current = 'raid';
    if (query.get('level') === 'frontier') current = 'frontier';
  }

  const links = [];
  for (const [group, destinations] of groups) {
    const section = document.createElement('div');
    section.className = 'game-menu-group';
    const label = document.createElement('p');
    label.textContent = group;
    section.append(label);
    for (const [id, name, href] of destinations) {
      const link = document.createElement('a');
      link.textContent = name;
      if (id === current) {
        link.setAttribute('aria-current', 'page');
        link.addEventListener('click', event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          closeAndFocus();
        });
      }
      section.append(link);
      links.push({ id, href, link });
    }
    nav.append(section);
  }

  function syncLinks() {
    const ford = arena?.value === 'ford' || current === 'raid';
    for (const { id, href, link } of links) {
      const separator = href.includes('?') ? '&' : '?';
      link.href = ford && !['cavalry', 'raid', 'frontier'].includes(id) ? `${href}${separator}arena=ford` : href;
    }
  }

  function closeAndFocus() {
    menu.open = false;
    summary.focus();
  }

  function closeOnExit(event) {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  }

  syncLinks();
  arena?.addEventListener('change', syncLinks);
  document.addEventListener('pointerdown', closeOnExit);
  document.addEventListener('focusin', closeOnExit);
  document.addEventListener('keydown', event => {
    if (menu.open && event.key === 'Escape') {
      event.preventDefault();
      closeAndFocus();
    }
  });
})();
