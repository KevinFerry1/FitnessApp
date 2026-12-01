function createSwitcher(groupSelector, buttonAttribute, panelPrefix) {
  const controls = document.querySelector(groupSelector);
  const buttons = [...controls.querySelectorAll(`button[${buttonAttribute}]`)];
  const panels = buttons.map((button) => document.getElementById(panelPrefix + button.getAttribute(buttonAttribute)));

  function select(selected) {
    buttons.forEach((button, index) => {
      button.setAttribute('aria-pressed', String(index === selected));
      panels[index].hidden = index !== selected;
    });
  }

  buttons.forEach((button, index) => button.addEventListener('click', () => select(index)));
  select(0);
  controls.hidden = false;
}

createSwitcher('.screen-controls', 'data-screen', 'screen-');
createSwitcher('.platform-controls', 'data-platform', 'setup-');

const dialog = document.getElementById('image-dialog');
if (typeof dialog.showModal === 'function') {
  const screenshot = dialog.querySelector('img');
  for (const link of document.querySelectorAll('.screenshot-link')) {
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      screenshot.src = link.href;
      screenshot.alt = link.closest('.screen-panel').querySelector('img').alt;
      dialog.showModal();
    });
  }
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

if (navigator.clipboard) {
  for (const block of document.querySelectorAll('.code')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy-code';
    button.textContent = 'Copy commands';
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(block.querySelector('code').textContent);
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Copy unavailable';
      }
    });
    block.append(button);
  }
}
