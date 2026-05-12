const TELEGRAM_BOT_TOKEN_PROPERTY = 'TELEGRAM_BOT_TOKEN';
const TELEGRAM_CHAT_ID_PROPERTY = 'TELEGRAM_CHAT_ID';

function onFormSubmit(event) {
  if (!event || !event.response) {
    throw new Error('This function must be run by an installed Google Form submit trigger.');
  }

  const itemResponses = event.response.getItemResponses();
  const name = String(itemResponses[1]?.getResponse() || '').trim();
  if (!name) {
    throw new Error('The second form item response was empty. Check that item 2 is the name field.');
  }

  const formTitle = FormApp.getActiveForm().getTitle();
  sendTelegramMessage(`${formTitle}에 ${name}이 새로운 응답을 제출하였습니다.`);
}

function sendTelegramMessage(text) {
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty(TELEGRAM_BOT_TOKEN_PROPERTY);
  const chatId = properties.getProperty(TELEGRAM_CHAT_ID_PROPERTY);

  if (!token || !chatId) {
    throw new Error('Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Script Properties first.');
  }

  const response = UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: chatId,
      text
    }),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();
  if (status < 200 || status >= 300) {
    throw new Error(`Telegram notification failed: ${status} ${response.getContentText()}`);
  }
}

function sendTestTelegramMessage() {
  sendTelegramMessage('Google Forms Telegram notification test');
}
