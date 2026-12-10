(() => {
  'use strict';

  const menu = document.querySelector('.game-menu');
  const summary = menu.querySelector('summary');
  const nav = menu.querySelector('nav');
  const arena = document.getElementById('skirmish-arena');
  const query = new URLSearchParams(location.search);
  const training = query.get('training');
  const spectator = query.get('spectator') === '1';
  const strategyPage = document.documentElement.dataset.frontierStrategy;
  const groups = [
    ['战斗', [
      ['battle', '2v2 武将战', './skirmish.html'],
      ['frontier', '四军争关', './skirmish.html?level=frontier'],
      ['frontier-spectator', '四军争关 · 观察者', './skirmish.html?level=frontier&spectator=1'],
      ['frontier-strategy', '四军争关 · 军师版', './frontier-strategy/index.html'],
      ['frontier-strategy-spectator', '军师版 · 观察者', './frontier-strategy/index.html?spectator=1'],
    ]],
    ['训练', [
      ['frontier-cavalry', '雁回关 · 骑兵测试', './skirmish.html?level=frontier-cavalry'],
      ['dummy', '木桩练习', './skirmish.html?training=dummy'],
      ['duel', '1v1 对练', './skirmish.html?training=duel'],
      ['charge', '铁骑冲锋', './skirmish.html?training=charge'],
      ['commander', '将领练习', './skirmish.html?training=commander'],
    ]],
  ];

  let current = ['dummy', 'duel', 'commander', 'charge'].includes(training) ? training : 'battle';
  if (query.get('level') === 'frontier') current = spectator ? 'frontier-spectator' : 'frontier';
  if (query.get('level') === 'frontier-cavalry') current = 'frontier-cavalry';
  if (strategyPage !== undefined) current = strategyPage === 'lan' ? null : spectator ? 'frontier-strategy-spectator' : 'frontier-strategy';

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
    const ford = arena.value === 'ford';
    for (const { id, href, link } of links) {
      const separator = href.includes('?') ? '&' : '?';
      link.href = ford && !id.startsWith('frontier') && id !== 'charge' ? `${href}${separator}arena=ford` : href;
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
  arena.addEventListener('change', syncLinks);
  document.addEventListener('pointerdown', closeOnExit);
  document.addEventListener('focusin', closeOnExit);
  document.addEventListener('keydown', event => {
    if (menu.open && event.key === 'Escape') {
      event.preventDefault();
      closeAndFocus();
    }
  });
})();
