// Copy buttons: the setup prompt and the install command. Say what was copied.
const toast = document.querySelector('.copy-toast');
let timer;

function copySelection(text) {
  const field = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  field.setAttribute('aria-hidden', 'true');
  field.className = 'offscreen';
  document.body.append(field);
  try {
    field.select();
    field.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
  }
}

async function copy(text) {
  // Copy synchronously inside the click, before awaiting the Clipboard API, which can be denied.
  if (copySelection(text)) return true;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const copied = await copy(button.dataset.copy);
    button.focus({ preventScroll: true });
    toast.textContent = copied ? button.dataset.copied : 'Couldn’t copy. Please try again.';
    toast.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => (toast.hidden = true), 3000);
  });
}

// The operating system switch: each system's disk use table, and the saving the pitch quotes.
// It opens on the visitor's system; phones match "Linux" (Android) or "Mac OS X" (iOS), and get macOS.
function detectPlatform() {
  const hint = navigator.userAgentData?.platform?.toLowerCase() ?? '';
  if (hint.includes('windows')) return 'windows';
  if (hint.includes('linux') || hint.includes('chrome os')) return 'linux';
  if (hint.includes('mac')) return 'mac';
  const agent = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod/.test(agent)) return 'mac';
  if (/Windows/.test(agent)) return 'windows';
  if (/Linux|X11|CrOS/.test(agent)) return 'linux';
  return 'mac';
}

const switches = [...document.querySelectorAll('.platform-switch button')];
const saving = document.querySelector('.saving');

function show(platform) {
  const button = switches.find((b) => b.dataset.platform === platform);
  if (!button) return;
  for (const b of switches) b.setAttribute('aria-pressed', String(b === button));
  for (const table of document.querySelectorAll('.disk-chart[data-platform]')) {
    table.hidden = table.dataset.platform !== platform;
  }
  saving.textContent = button.dataset.saving;
}

for (const button of switches) button.addEventListener('click', () => show(button.dataset.platform));
show(detectPlatform());
