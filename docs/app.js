import { API_URL } from './config.js';
import { prepareFile } from './photo.js';

const key = location.hash.slice(1);
const room = document.querySelector('#room');
const status = document.querySelector('#status');
const items = document.querySelector('#items');
const refresh = document.querySelector('#refresh');
const file = document.querySelector('#file');
const message = document.querySelector('#message');
const encoder = new TextEncoder();
const dateFormat = new Intl.DateTimeFormat('ja', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
let refreshing;
let renderedEntries;

window.addEventListener('hashchange', () => location.reload());

function announce(element, text, error = false) {
  element.textContent = text;
  element.dataset.error = error;
}

async function request(path = '', options = {}) {
  const response = await fetch(API_URL + path, {
    ...options,
    cache: 'no-store',
    credentials: 'omit',
    headers: { Authorization: 'Bearer ' + key, ...options.headers },
  });
  if (!response.ok) {
    const errors = {
      401: '共有用URLを確認してください。',
      404: '保存期限が切れたか、共有内容が見つかりません。',
      413: '送信できるサイズを超えています。',
      429: '共有一覧がいっぱいです。時間を置いてお試しください。',
    };
    throw new Error(errors[response.status] ?? '通信に失敗しました。時間を置いてお試しください。');
  }
  return response;
}

function addItem(entry) {
  const item = document.createElement('li');
  const time = document.createElement('small');
  time.textContent = dateFormat.format(new Date(entry.createdAt));
  const label = document.createElement('p');
  label.textContent = entry.kind === 'text' ? entry.preview || 'テキスト' : entry.name;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.textContent = entry.kind === 'text' ? 'コピー' : 'ダウンロード';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const response = request('?item=' + encodeURIComponent(entry.id));
      if (entry.kind === 'text') {
        // Start the clipboard operation during the click, including on iOS Safari.
        const textBlob = response.then(async (result) => new Blob([await result.text()], { type: 'text/plain' }));
        if (typeof ClipboardItem === 'function' && navigator.clipboard?.write) {
          await Promise.all([navigator.clipboard.write([new ClipboardItem({ 'text/plain': textBlob })]), textBlob]);
        } else {
          await navigator.clipboard.writeText(await (await textBlob).text());
        }
        button.textContent = 'コピー済み';
      } else {
        const url = URL.createObjectURL(await (await response).blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = entry.name;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch (error) {
      announce(status, error.message, true);
    } finally {
      button.disabled = false;
    }
  });
  item.append(time, label, button);
  return item;
}

function load({ quiet = false } = {}) {
  if (refreshing) return refreshing;
  refresh.disabled = true;
  refreshing = (async () => {
    try {
      const entries = await (await request()).json();
      const signature = JSON.stringify(entries);
      if (signature !== renderedEntries) {
        items.replaceChildren(...entries.map(addItem));
        renderedEntries = signature;
      }
      if (!quiet || !status.textContent) announce(status, entries.length ? '' : '共有された内容はまだありません。');
    } catch (error) {
      if (!quiet || !status.textContent) announce(status, error.message, true);
    } finally {
      refresh.disabled = false;
      refreshing = undefined;
    }
  })();
  return refreshing;
}

function onSend(formId, getUpload, feedback = status) {
  const form = document.querySelector(formId);
  const submit = form.querySelector('button');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    const input = form.querySelector('input[type="file"]');
    if (input) input.disabled = true;
    try {
      const { body, headers } = await getUpload();
      announce(feedback, '送信中…');
      await request('', { method: 'POST', body, headers });
      form.reset();
      if (refreshing) await refreshing;
      announce(feedback, '送信しました。');
      await load({ quiet: true });
    } catch (error) {
      announce(feedback, error.message, true);
    } finally {
      submit.disabled = false;
      if (input) input.disabled = false;
    }
  });
}

if (/^[A-Za-z0-9_-]{43}$/.test(key)) {
  room.hidden = false;
  onSend('#text-form', () => {
    if (!message.value.trim()) throw new Error('テキストを入力してください。');
    if (encoder.encode(message.value).length > 64000) throw new Error('テキストが長すぎます。');
    return { body: message.value, headers: { 'X-Share-Type': 'text' } };
  });
  const fileStatus = document.querySelector('#file-status');
  onSend('#file-form', async () => {
    const selected = file.files[0];
    if (!selected) throw new Error('ファイルを選んでください。');
    const { body, name } = await prepareFile(selected, () => announce(fileStatus, '画像を処理中…'));
    return { body, headers: { 'X-Share-Type': 'file', 'X-Share-Name': encodeURIComponent(name) } };
  }, fileStatus);
  refresh.addEventListener('click', () => load());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) load();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) load();
  });
  setInterval(() => {
    if (!document.hidden) load({ quiet: true });
  }, 30000);
  document.querySelector('#copy-url').addEventListener('click', async () => {
    const result = document.querySelector('#url-status');
    try {
      await navigator.clipboard.writeText(location.href);
      announce(result, '共有用URLをコピーしました。');
    } catch {
      announce(result, 'アドレス欄からURLをコピーしてください。', true);
    }
  });
  announce(status, '読み込み中…');
  load();
} else {
  document.querySelector('#missing').hidden = false;
}
