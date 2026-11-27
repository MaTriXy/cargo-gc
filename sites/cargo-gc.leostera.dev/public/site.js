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
