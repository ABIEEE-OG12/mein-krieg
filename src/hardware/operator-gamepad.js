const navigation = { previous: -1, next: 1, left: -1, right: 1 };

function focus(control) {
  control.focus({ preventScroll: true });
  control.scrollIntoView({ block: 'nearest' });
}

export function navigateOperatorPanel(root, action) {
  const controls = [...root.querySelectorAll('button:enabled')];
  const index = controls.indexOf(root.activeElement);
  const direction = navigation[action];
  if (action === 'confirm') {
    if (index < 0 && controls.length) focus(controls[0]);
    else if (index >= 0) controls[index].click();
    return;
  }
  if (!direction || !controls.length) return;

  const next = index < 0 ? (direction > 0 ? 0 : controls.length - 1)
    : (index + direction + controls.length) % controls.length;
  focus(controls[next]);
}
