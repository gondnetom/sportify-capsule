# Sportify 곡 목록

지금 `public/data/tracks.json` 은 비어 있다. 유튜버 채널 데이터는 이 프로젝트에서 뺐고, 곡이 필요해지면 그때 받는다.

한 곡의 칸은 다음과 같다.

| 칸 | 출처 |
| --- | --- |
| 제목, 아티스트, 작곡·작사 | MusicBrainz |
| 앨범 이미지 | Cover Art Archive |
| 청취 수, 그걸 기준으로 한 랭크 | ListenBrainz |
| Spotify / Apple Music / YouTube 링크 | MusicBrainz URL 관계. 없으면 제목으로 검색 |

받는 방법:

`npm run data:fetch` 가 장르마다 공식 녹음 1,000곡을 MusicBrainz에서 찾고, ListenBrainz 청취 수로 랭크를 매긴다. 연락 메일은 `.env` 의 `MB_CONTACT` 다. 없으면 GitHub 저장소 주소를 User-Agent에 쓴다.

검색식 예:

```json
{
  "recordings": [],
  "searches": [{ "query": "tag:k-pop AND status:official", "pack": "kpop", "limit": 25 }]
}
```

장르 키: `pop` `rock` `metal` `punk` `hiphop` `rnb` `electronic` `jazz` `blues` `classical` `folk` `country` `funk` `reggae` `latin` `world` `ambient` `soundtrack` `kpop` `jpop` `vocaloid`

이 저장소의 git 원격과 Cloudflare Worker(`sportify-capsule`)는 유튜버 캡슐 가챠(`youtuberpopup`, `ytcapsule.fun`)와 분리되어 있다. 도메인과 새 GitHub 저장소는 정하기 전에는 연결하지 않는다.
