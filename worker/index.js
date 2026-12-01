// wrangler.jsonc 의 run_worker_first 경로(HTML 진입점, 옛 GitHub Pages 경로)만 이 Worker 를 거친다.
// 정적 리소스는 Cloudflare 가 바로 서빙한다.

const SHARE_META = 'meta[property="og:url"], meta[property="og:image"], meta[name="twitter:image"]';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const canonical = (env.CANONICAL_ORIGIN || '').replace(/\/+$/, '');

    if (canonical && url.origin !== canonical) {
      return Response.redirect(canonical + url.pathname + url.search, 301);
    }

    // 예전 GitHub Pages 주소(/youtuberpopup/...)로 공유된 링크
    if (url.pathname === '/youtuberpopup' || url.pathname.startsWith('/youtuberpopup/')) {
      return Response.redirect(`${url.origin}/${url.search}`, 301);
    }

    const res = await env.ASSETS.fetch(request);
    if (!(res.headers.get('content-type') || '').includes('text/html')) return res;

    // 링크 미리보기 크롤러는 절대 주소가 필요하다. 도메인을 하드코딩하지 않고 요청 도메인으로 채운다.
    const origin = canonical || url.origin;
    return new HTMLRewriter()
      .on(SHARE_META, {
        element(el) {
          const v = el.getAttribute('content');
          if (v && v.startsWith('/')) el.setAttribute('content', origin + v);
        },
      })
      .transform(res);
  },
};
