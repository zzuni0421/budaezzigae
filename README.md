# 부대찌개

친구들끼리 초대 링크로 모여 즐기는 미니게임 플랫폼.

## 개발 환경

- Vite
- HTML, CSS, JavaScript
- Supabase Realtime 연동 예정
- Cloudflare Pages 배포 예정

## 실행

```bash
npm install
npm run dev
```

## 현재 구현

- 반응형 게임 로비
- 닉네임 브라우저 저장
- 6개 게임 선택 카드
- 방 생성 및 초대 코드 참가 UI
- 게임별 랭킹 화면 UI

## 다음 단계

현재 방 생성·참가와 랭킹은 화면 단계이며 실제 멀티플레이 서버는 연결되지 않았습니다. Supabase 프로젝트 설정과 데이터베이스 정책을 추가한 뒤 실시간 방 시스템을 구현해야 합니다.
