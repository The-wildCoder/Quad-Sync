// An (i) next to every setting; hovering it explains what the setting does.
(() => {
  const HELP = {
    presets: 'Save your settings under a name and load them again.',
    auto: 'Synchronizes all videos and trims them to the same length.',
    mode: 'How the videos are arranged.',
    role: 'What kind of recording this is. Affects layout and sync.', main: 'The other videos are aligned to this one.',
    cover: 'Fills the box and cuts off the edges.', 
    in: 'Cuts away the beginning.', out: 'Where this video ends.', offset: 'Moves the video in time to match the others.',
    nudge: 'Small correction of up to 2 seconds on top of the sync.', 
    temp: 'Left is colder (blue), right is warmer (orange).', 
    guess: 'Applies the uncertain sync result.',
    lock: 'Keeps width and height in proportion.', 
    continuous: 'Shows the logo from start to end.',
    type: 'Kind of animation.', dur: 'How long the animation takes.', delay: 'Waits before (in) or ends before (out).',
    ease: 'How the animation speeds up and slows down.'
  };
  const TEXT = {
    'Sync by sticks': 'Synchronizes using your stick movements.', 
    'Restore logo shape': 'Restores the original proportions.', Align: 'Places the logo at an edge or the middle.',
    'Corners and center': 'Places the logo in a corner or the center.', 
    'Align inside safe area (5%)': 'Keeps a margin to the edges when aligning.', 'Show safe-area guides': 'Draws the margin in the preview.',
    'Snap to edges and overlays (Alt: off)': 'Logos snap to edges while dragging.', 'Snap to grid': 'Logos snap to a grid while dragging.',
    'Start at playhead': 'Logo starts at the current time.', 
  };
  const icon = text => {
    const i = Object.assign(document.createElement('span'), { className: 'i', textContent: 'i', onclick: e => e.preventDefault() });
    i.dataset.tip = text;
    return i;
  };
  function decorate() {
    for (const el of document.querySelectorAll('input,select,button,.sub,label.f>span')) {
      if (el.dataset.info || el.closest('.tabs') || (el.type === 'range' && el.parentNode.classList.contains('nv'))) continue;
      const k = el.dataset.k, label = el.closest('label');
      const help = HELP[k] || HELP[el.dataset.f] || HELP[k?.split('.')[1]] || HELP[el.id] || TEXT[(label || el).textContent.trim()];
      if (!help || el.matches('label.f>span') && label.querySelector('[data-k]')) continue;
      el.dataset.info = 1;
      if (!label) el.after(icon(help));
      else if (label.querySelector(':scope>span')) label.querySelector(':scope>span').append(icon(help));
      else label.insertBefore(icon(help), label.querySelector('output,input[type=range]'));
    }
  }
  const tip = Object.assign(document.createElement('div'), { id: 'tip', hidden: true });
  document.body.append(tip);
  addEventListener('mouseover', e => {
    const text = e.target.dataset?.tip;
    tip.hidden = !text;
    if (!text) return;
    tip.textContent = text;
    const r = e.target.getBoundingClientRect();
    tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 4, r.left)) + 'px';
    tip.style.top = (r.bottom + tip.offsetHeight + 6 > innerHeight ? r.top - tip.offsetHeight - 6 : r.bottom + 6) + 'px';
  });
  new MutationObserver(decorate).observe(document.body, { childList: true, subtree: true });
  decorate();
})();
