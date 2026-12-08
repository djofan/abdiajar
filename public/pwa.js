let installPrompt = null, registration = null, started = false, applyingUpdate = false, installedInSession = false;
const isInstalled = () => installedInSession || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const inExam = () => location.hash.split('/')[0] === '#ujian';

function updateStatus() {
  document.documentElement.classList.toggle('pwa-installed', isInstalled());
  const root = document.getElementById('pwa-status');
  if (!root) return;
  const offline = navigator.onLine === false;
  const waiting = !!registration?.waiting;
  root.hidden = !offline && (!waiting || inExam());
  root.querySelector('p').textContent = offline
    ? 'Koneksi terputus. Sambungkan internet untuk menyimpan perubahan.'
    : 'Versi baru Abdiajar siap digunakan.';
  root.querySelector('button').hidden = offline || inExam();
}

function showInstallGuide() {
  if (document.getElementById('pwa-install-dialog')) return;
  const previous = document.activeElement, dialog = document.createElement('dialog');
  dialog.id = 'pwa-install-dialog';
  dialog.className = 'pwa-dialog';
  dialog.setAttribute('aria-labelledby', 'pwa-install-title');
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const secure = window.isSecureContext;
  dialog.innerHTML = `<button class="icon-button pwa-close" type="button" aria-label="Tutup petunjuk pemasangan">×</button>
    <img src="/icons/icon-192.png" width="64" height="64" alt="">
    <h2 id="pwa-install-title">Abdiajar di layar utamamu.</h2>
    <p>Buka ruang belajar dengan cepat, langsung dari ikon Abdiajar.</p>
    ${!secure ? '<p class="notice">Pemasangan memerlukan alamat HTTPS. Untuk uji di komputer ini, buka http://localhost:3000.</p>'
      : ios ? '<ol><li>Buka Abdiajar di Safari.</li><li>Ketuk <strong>Bagikan</strong>.</li><li>Pilih <strong>Tambah ke Layar Utama</strong>, lalu <strong>Tambah</strong>.</li></ol>'
      : '<ol><li>Buka menu browser <strong>⋮</strong> atau <strong>…</strong>.</li><li>Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.</li><li>Konfirmasikan pemasangan Abdiajar.</li></ol><p class="pwa-guide-note">Jika pilihan belum tersedia, gunakan Chrome atau Edge dan buka kembali halaman ini saat terhubung.</p>'}
    <p class="pwa-guide-note">Internet tetap diperlukan untuk mengakses dan menyimpan data belajar.</p>
    <button type="button" class="btn wide pwa-guide-done">Mengerti</button>`;
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('.pwa-close,.pwa-guide-done')) dialog.close();
  });
  dialog.addEventListener('close', () => {dialog.remove();previous?.focus();});
  document.body.append(dialog);
  dialog.showModal();
}

export async function installApp() {
  if (isInstalled()) return;
  if (!installPrompt) {showInstallGuide();return;}
  const prompt = installPrompt;
  installPrompt = null;
  try {await prompt.prompt();await prompt.userChoice;} catch {showInstallGuide();}
}

export function mountPwa() {
  if (started) return;
  started = true;
  const status = document.createElement('aside');
  status.id = 'pwa-status';
  status.className = 'pwa-notice';
  status.hidden = true;
  status.setAttribute('aria-label', 'Status aplikasi');
  status.innerHTML = '<p role="status" aria-live="polite"></p><button type="button" class="btn small">Perbarui</button>';
  status.querySelector('button').addEventListener('click', () => {
    if (!registration?.waiting || inExam() || navigator.onLine === false) return;
    applyingUpdate = true;
    registration.waiting.postMessage({type: 'APPLY_UPDATE'});
  });
  document.body.append(status);
  window.addEventListener('beforeinstallprompt', event => {event.preventDefault();installPrompt = event;});
  window.addEventListener('appinstalled', () => {installPrompt = null;installedInSession = true;document.documentElement.classList.add('pwa-installed');});
  window.addEventListener('online', updateStatus);
  window.addEventListener('offline', updateStatus);
  window.addEventListener('hashchange', updateStatus);
  updateStatus();
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (applyingUpdate && !inExam()) location.reload();
  });
  void navigator.serviceWorker.register('/sw.js', {scope: '/', updateViaCache: 'none'}).then(value => {
    registration = value;
    document.documentElement.dataset.pwaReady = 'true';
    updateStatus();
    registration.addEventListener('updatefound', () => {
      registration.installing?.addEventListener('statechange', updateStatus);
    });
  }).catch(() => {document.documentElement.dataset.pwaReady = 'false';});
}
