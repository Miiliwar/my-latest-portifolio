/**
 * MiliChat (Ask Miili AI) embeddable widget.
 *
 * Usage on any website:
 *   <script src="https://YOUR-DOMAIN/widget.js" data-title="Ask Miili AI" data-position="right" defer></script>
 * Optional attributes: data-title, data-color, data-position="left|right".
 */
(function () {
  if (window.__miiliAssistantWidgetLoaded) return;
  window.__miiliAssistantWidgetLoaded = true;

  var script = document.currentScript;
  if (!script || !script.src) return;

  var origin = new URL(script.src).origin;
  var color = script.getAttribute('data-color') || '#10b981';
  var position = script.getAttribute('data-position') === 'left' ? 'left' : 'right';
  var label = script.getAttribute('data-title') || 'Ask Miili AI';

  var style = document.createElement('style');
  style.textContent =
    '.miili-aw-btn{position:fixed;bottom:20px;' + position + ':20px;z-index:2147483000;display:flex;align-items:center;gap:8px;' +
    'border:none;border-radius:999px;padding:12px 18px;cursor:pointer;color:#052e22;font:600 14px/1 system-ui,-apple-system,sans-serif;' +
    'box-shadow:0 10px 30px rgba(0,0,0,.35);transition:transform .15s ease}' +
    '.miili-aw-btn:hover{transform:translateY(-2px)}' +
    '.miili-aw-panel{position:fixed;bottom:84px;' + position + ':20px;z-index:2147483000;width:390px;max-width:calc(100vw - 32px);' +
    'height:600px;max-height:calc(100vh - 120px);border:1px solid rgba(255,255,255,.14);border-radius:16px;overflow:hidden;background:#121215;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.55);display:none}' +
    '.miili-aw-panel.open{display:block}' +
    '@media(max-width:480px){.miili-aw-panel{width:calc(100vw - 24px);height:70vh;bottom:76px;' + position + ':12px}}';
  document.head.appendChild(style);

  var button = document.createElement('button');
  button.className = 'miili-aw-btn';
  button.type = 'button';
  button.style.backgroundColor = color;
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var text = document.createElement('span');
  text.textContent = label;
  button.appendChild(text);

  var frame = document.createElement('iframe');
  frame.className = 'miili-aw-panel';
  frame.title = label;
  frame.setAttribute('allow', 'microphone');

  button.addEventListener('click', function () {
    var open = frame.classList.toggle('open');
    if (open && !frame.src) {
      var embedUrl = new URL('/embed', origin);
      embedUrl.searchParams.set('title', label);
      frame.src = embedUrl.toString();
    }
    button.setAttribute('aria-expanded', String(open));
  });

  document.body.appendChild(button);
  document.body.appendChild(frame);
})();

