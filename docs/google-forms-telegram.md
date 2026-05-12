# Google Forms Telegram 알림 설정

아래 스크립트는 Google Form 응답 제출 시 설문의 2번 항목을 이름으로 읽고, 텔레그램으로 다음 형식의 알림을 보냅니다.

```text
설문제목에 이름이 새로운 응답을 제출하였습니다.
```

## 대상 설문

- 자세평가: https://docs.google.com/forms/d/1qBDFMNGTwGi3rtaWkJ-8O1XaYTLwzGD-NaRfkfexrCY/edit
- 자기신체평가: https://docs.google.com/forms/d/1qpiKoUupthkZThD61v0oJQxouFUGTcFCcAvxaojU4HE/edit

## 설치 절차

두 설문 각각에서 아래 절차를 한 번씩 진행합니다.

1. Google Form 편집 화면에서 `확장 프로그램` > `Apps Script`를 엽니다.
2. `scripts/google-form-telegram-notifier.gs` 내용을 Apps Script 편집기에 붙여 넣습니다.
3. `프로젝트 설정` > `스크립트 속성`에 아래 값을 추가합니다.

```text
TELEGRAM_BOT_TOKEN=텔레그램 봇 토큰
TELEGRAM_CHAT_ID=텔레그램 채팅 ID
```

4. `트리거` > `트리거 추가`를 선택합니다.
5. 실행할 함수는 `onFormSubmit`, 이벤트 소스는 `설문지에서`, 이벤트 유형은 `양식 제출 시`로 설정합니다.
6. 권한 승인 후 `sendTestTelegramMessage`를 한 번 실행해 텔레그램 수신을 확인합니다.

## 주의사항

- 설문의 2번 항목이 이름 입력 문항이어야 합니다.
- 텔레그램 토큰은 GitHub에 커밋하지 말고 Script Properties에만 저장합니다.
- 봇이 해당 채팅방에 메시지를 보낼 수 있어야 합니다.
