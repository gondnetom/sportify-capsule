/** 폰은 Spotify → Apple Music → YouTube Music 순으로 앱을 연다. 컴퓨터는 YouTube. */

const queryOf = (track) => [track.artist, track.name].filter(Boolean).join(' ').trim();

const isAndroidPhone = () => /Android/i.test(navigator.userAgent) && /Mobile/i.test(navigator.userAgent);

export function isPhone() {
  const ua = navigator.userAgent || '';
  if (/iPad|Tablet/i.test(ua)) return false;
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return false;
  return /iPhone|iPod/.test(ua) || isAndroidPhone();
}

function spotifyId(track) {
  const raw = track.spotify || '';
  const fromUrl = /open\.spotify\.com\/track\/([A-Za-z0-9]+)/.exec(raw);
  if (fromUrl) return fromUrl[1];
  if (/^[A-Za-z0-9]{10,}$/.test(raw)) return raw;
  return '';
}

function videoId(track) {
  const raw = track.youtube || '';
  const fromUrl = /(?:[?&]v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(raw);
  return fromUrl ? fromUrl[1] : '';
}

function youtubeWatch(track) {
  const id = videoId(track);
  if (id) return `https://www.youtube.com/watch?v=${id}`;
  if (/^https?:\/\/(www\.)?youtube\.com\//i.test(track.youtube || '')) return track.youtube;
  const q = encodeURIComponent(queryOf(track));
  return `https://www.youtube.com/results?search_query=${q}`;
}

function spotifyApp(track) {
  const id = spotifyId(track);
  if (id) return `spotify:track:${id}`;
  return `spotify:search:${encodeURIComponent(queryOf(track))}`;
}

function spotifyWeb(track) {
  const id = spotifyId(track);
  if (id) return `https://open.spotify.com/track/${id}`;
  return `https://open.spotify.com/search/${encodeURIComponent(queryOf(track))}`;
}

function appleTarget(track) {
  if (track.apple) return track.apple;
  return `music://music.apple.com/search?term=${encodeURIComponent(queryOf(track))}`;
}

function appleWeb(track) {
  if (track.apple && /^https?:/i.test(track.apple)) return track.apple;
  return `https://music.apple.com/search?term=${encodeURIComponent(queryOf(track))}`;
}

function ytMusicWeb(track) {
  const id = videoId(track);
  if (id) return `https://music.youtube.com/watch?v=${id}`;
  return `https://music.youtube.com/search?q=${encodeURIComponent(queryOf(track))}`;
}

function uniquePhoneTargets(track) {
  const urls = [];
  if (spotifyId(track)) urls.push(isAndroidPhone() ? spotifyWeb(track) : spotifyApp(track));
  if (track.apple) urls.push(isAndroidPhone() ? appleWeb(track) : appleTarget(track));
  if (videoId(track)) urls.push(ytMusicWeb(track));
  return urls;
}

function desktopTarget(track) {
  if (videoId(track)) return youtubeWatch(track);
  if (spotifyId(track)) return spotifyWeb(track);
  if (track.apple && /^https?:/i.test(track.apple)) return track.apple;
  return youtubeWatch(track);
}

function androidIntent(webUrl, pkg, fallback) {
  const path = webUrl.replace(/^https?:\/\//, '');
  return `intent://${path}#Intent;scheme=https;package=${pkg};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

function openChain(urls) {
  let i = 0;
  const next = () => {
    if (i >= urls.length) return;
    const url = urls[i++];
    let left = false;
    const mark = () => {
      left = true;
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') mark();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', mark);
    window.addEventListener('blur', mark);
    setTimeout(() => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', mark);
      window.removeEventListener('blur', mark);
      if (!left && document.visibilityState === 'visible') next();
    }, 1100);
    window.location.href = url;
  };
  next();
}

export function openListen(track) {
  if (!queryOf(track) && !track.spotify && !track.apple && !track.youtube) return;
  if (!isPhone()) {
    window.open(desktopTarget(track), '_blank', 'noopener');
    return;
  }
  const unique = uniquePhoneTargets(track);
  const chain = unique.length ? unique : [spotifyApp(track), appleTarget(track), ytMusicWeb(track)];
  openChain(chain);
}
