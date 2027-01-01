// pemutar milik sendiri untuk sumber berupa file video (mp4 / m3u8)
function tkPlayer(video) {
  const btn = (text, label, onclick) => el('button', { type: 'button', className: 'pl-btn', 'aria-label': label, onclick }, text);
  const fmt = s => {
    if (!Number.isFinite(s)) return '0:00';
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, d = String(Math.floor(s) % 60).padStart(2, '0');
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + d;
  };
  video.controls = false;
  const toggle = () => video.paused ? video.play().catch(() => {}) : video.pause();
  const skip = n => { video.currentTime = Math.max(0, video.currentTime + n); };
  const play = btn('▶', 'Putar atau jeda', toggle);
  const time = el('span', { className: 'pl-time' }, '0:00 / 0:00');
  const seek = el('input', { type: 'range', min: 0, max: 1000, value: 0, className: 'pl-seek', 'aria-label': 'Posisi video' });
  const speeds = [1, 1.25, 1.5, 2, 0.75];
  const speed = btn('1x', 'Kecepatan', () => {
    video.playbackRate = speeds[(speeds.indexOf(video.playbackRate) + 1) % speeds.length];
    speed.textContent = video.playbackRate + 'x';
  });
  const full = btn('⛶', 'Layar penuh', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (box.requestFullscreen) box.requestFullscreen();
    else video.webkitEnterFullscreen?.(); // iPhone
  });
  const msg = el('p', { className: 'pl-msg' });
  const box = el('div', { className: 'pl', tabIndex: 0 }, video, msg,
    el('div', { className: 'pl-bar' }, seek,
      el('div', { className: 'pl-row' }, play, btn('−10', 'Mundur 10 detik', () => skip(-10)),
        btn('+10', 'Maju 10 detik', () => skip(10)), time, speed, full)));

  const paint = () => {
    time.textContent = fmt(video.currentTime) + ' / ' + fmt(video.duration);
    if (video.duration) seek.value = video.currentTime / video.duration * 1000;
  };
  let timer;
  const wake = () => {
    box.classList.remove('idle');
    clearTimeout(timer);
    timer = setTimeout(() => !video.paused && box.classList.add('idle'), 2500);
  };
  seek.addEventListener('input', () => { if (video.duration) video.currentTime = seek.value / 1000 * video.duration; });
  video.addEventListener('timeupdate', paint);
  video.addEventListener('loadedmetadata', paint);
  video.addEventListener('play', () => { play.textContent = '❚❚'; wake(); });
  video.addEventListener('pause', () => { play.textContent = '▶'; wake(); });
  video.addEventListener('waiting', () => { msg.textContent = 'Memuat…'; });
  video.addEventListener('playing', () => { msg.textContent = ''; });
  video.addEventListener('error', () => { msg.textContent = 'Video gagal dimuat, pilih server lain'; });
  // ketukan pertama saat kontrol tersembunyi hanya memunculkan kontrol
  video.addEventListener('click', () => { if (!box.classList.contains('idle')) toggle(); wake(); });
  box.addEventListener('pointermove', wake);
  box.addEventListener('keydown', e => {
    const act = { ' ': toggle, ArrowLeft: () => skip(-10), ArrowRight: () => skip(10) }[e.key];
    if (act && e.target === box) { e.preventDefault(); act(); wake(); }
  });
  return box;
}
