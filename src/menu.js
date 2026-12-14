const views = {
  fragments: { title: 'FRAGMENTS', description: 'No fragments available.' },
  system: { title: 'SYSTEM' },
  exit: { title: 'SIGNAL CLOSED', description: 'Return to reconnect.' },
};

export function mountMenu({ titleView, subview, heading, description, actions, backHint, setMotion, getMotion, start, test }) {
  const titleButtons = Array.from(titleView.querySelectorAll('button'));
  let buttons = titleButtons;
  let selected = 0;
  let titleSelection = 0;

  function select(index, focus = false) {
    selected = (index + buttons.length) % buttons.length;
    buttons.forEach((button, position) => {
      const active = position === selected;
      button.dataset.selected = String(active);
      button.tabIndex = active ? 0 : -1;
    });
    if (focus) buttons[selected].focus({ preventScroll: true });
  }

  function showTitle() {
    subview.hidden = true;
    titleView.hidden = false;
    backHint.hidden = true;
    buttons = titleButtons;
    select(titleSelection, true);
  }

  function makeButton(label, activate) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', activate);
    actions.append(button);
    return button;
  }

  function showView(name) {
    if (subview.hidden) titleSelection = selected;
    const view = views[name];
    subview.dataset.view = name;
    heading.textContent = view.title;
    description.textContent = view.description ?? '';
    description.hidden = !view.description;
    actions.replaceChildren();
    if (name === 'system') {
      const motion = makeButton('Reduced motion', () => setMotion(!getMotion()));
      motion.dataset.motion = '';
      updateMotion();
    }
    makeButton('Return', showTitle);
    buttons = Array.from(actions.querySelectorAll('button'));
    titleView.hidden = true;
    subview.hidden = false;
    backHint.hidden = false;
    select(0, true);
  }

  function updateMotion() {
    const motion = actions.querySelector('[data-motion]');
    if (!motion) return;
    const reduced = getMotion();
    motion.setAttribute('aria-pressed', String(reduced));
    motion.textContent = `Reduced motion ${reduced ? 'ON' : 'OFF'}`;
  }

  for (const button of titleButtons) {
    button.addEventListener('click', () => {
      select(titleButtons.indexOf(button));
      const action = button.dataset.action;
      if (action === 'start' || action === 'test') {
        titleSelection = selected;
        titleView.hidden = true;
        if (action === 'test') test();
        else start();
      } else showView(action);
    });
  }

  function selectFromTarget(event) {
    const index = buttons.indexOf(event.target.closest('button'));
    if (index === -1 || index === selected) return;
    const moveFocus = event.type === 'pointermove' && buttons.includes(document.activeElement);
    select(index, moveFocus);
  }
  for (const view of [titleView, subview]) {
    view.addEventListener('pointermove', selectFromTarget);
    view.addEventListener('focusin', selectFromTarget);
  }

  select(0);
  return {
    showTitle,
    hideTitle() {
      titleView.hidden = true;
      subview.hidden = true;
    },
    updateMotion,
    dispatch(action) {
      if (action === 'previous') select(selected - 1, true);
      if (action === 'next') select(selected + 1, true);
      if (action === 'confirm') buttons[selected].click();
      if ((action === 'back' || action === 'menu') && !subview.hidden) showTitle();
    },
  };
}
