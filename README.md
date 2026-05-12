# 학부모 상담 예약 웹사이트

배포 URL: https://booking.asgs.pl

## 실행 구조

- `server.js`: 예약 API, 선착순 슬롯 잠금, 변경/취소, Google Sheets/Telegram 연동
- `public/`: 학부모가 사용하는 예약 화면
- `data/reservations.json`: 현재 예약 데이터
- `~/Library/LaunchAgents/pl.asgs.booking.plist`: Mac 로그인 시 서버 자동 실행
- `~/.cloudflared/config.yml`: `booking.asgs.pl`을 `localhost:3000`으로 터널링

## Google Sheets / Telegram 설정

`.env.example`을 참고해 `.env`를 만들고 값을 채웁니다.

```bash
cp .env.example .env
```

필수 값:

- `GOOGLE_CLIENT_EMAIL`: Google Cloud 서비스 계정 이메일
- `GOOGLE_PRIVATE_KEY`: 서비스 계정 JSON의 private key
- `GOOGLE_SHEET_ID`: 기본값은 요청받은 스프레드시트 ID
- `TELEGRAM_BOT_TOKEN`: 텔레그램 봇 토큰
- `TELEGRAM_CHAT_ID`: 알림을 받을 채팅 또는 그룹 ID

Google Sheets 사용 전, 스프레드시트를 서비스 계정 이메일에 편집자로 공유해야 합니다.
`GOOGLE_SHEET_NAME`은 비워두면 URL의 `gid=0` 탭을 자동으로 사용합니다.

환경변수를 바꾼 뒤 서버를 재시작합니다.

```bash
launchctl kickstart -k gui/$(id -u)/pl.asgs.booking
```

## 운영 명령

```bash
npm start
```

자동 실행 상태 확인:

```bash
launchctl list | rg pl.asgs.booking
```

로그 확인:

```bash
tail -f ~/Library/Logs/asgs-booking/out.log
tail -f ~/Library/Logs/asgs-booking/error.log
```

Cloudflare 터널 상태 확인:

```bash
launchctl list | rg com.cloudflare.cloudflared
curl -I https://booking.asgs.pl
```

## Google Forms Telegram 알림

자세평가/자기신체평가 Google Form 응답 알림은 각 설문에 Apps Script 트리거를 설치해서 처리합니다.
설치 스크립트와 절차는 [docs/google-forms-telegram.md](docs/google-forms-telegram.md)를 참고합니다.
