# Публикация LastSticker Customizer 1.8.1 в Chrome Web Store

## 0. Текущее состояние

- В Store опубликована **1.8.0** (страница магазина отдаёт `manifest.json` версии 1.8.0). Предыдущая опубликованная версия — **1.7.1**.
- Версия **1.8.1** подготовлена в ветке `release/1.8.1`; это патч-релиз к 1.8.0 — исправление залипающего бейджа «!» на иконке. Коммиты: `18fe201` (фикс), `8d222db` (релиз).
- GitHub release **v1.8.1** опубликован; ZIP прикреплён: `laststicker-search-1.8.1.zip`, 477 054 байта, SHA256 `A26C121DBE668AB35EB87B19215E20A7E4132D44DD3CAE38D080E16FEAB13083`. Для Store используйте именно этот ZIP из релиза: локальная сборка на Windows отличается CRLF/LF и имеет другой SHA.
- Пакет **1.8.1** в Chrome Web Store ещё не загружен: переменные `CWS_*` в окружении не заданы. Загрузка — через Dashboard в разделе **Упаковка** или `npm run publish:store` с токеном (см. `store/api-upload.md`).
- Новых разрешений нет: набор тот же, что у 1.8.0 (`storage`, `unlimitedStorage`, `scripting`, `offscreen`, `alarms`, host permissions для `laststicker.ru` и `www.laststicker.ru`).
- Описание карточки не меняется: остаётся текст 1.8.0 (`store/description-1.8.0.txt`).
- «Что нового»: `store/whats-new-1.8.1.txt`.
- Политика не меняется: `PRIVACY.md`, `docs/privacy.html`.
- Скриншоты, промо и marquee не меняются — номера версии на них нет.
- **Не отправлять на проверку без отдельного согласования.**

## 1. Проверить версию и собрать ZIP

```bash
git checkout release/1.8.1
npm ci
npm test -- --runInBand --coverage
npm run lint
npm run package
```

Проверить:

- в `manifest.json`, `package.json` и `package-lock.json` версия **1.8.1**;
- ZIP: `dist/laststicker-search-1.8.1.zip`, внутри `manifest.json` в корне и версия **1.8.1**;
- внутри есть `job-state.js`, `auto-update.js`, `keepalive.js`, `auction-favorites.js`,
  `collections-filter.js`, `collections-filter.css`, `welcome.*`, `theme.*`, `popup.*`,
  `scroll-widget.*`, `icons/black/*`;
- нет тестов, `node_modules`, `docs/`, `store/` и `AUDIT.md`;
- набор разрешений совпадает с 1.8.0;
- размер и SHA256 совпадают с `store/release-notes-1.8.1.md`.

Для Store используйте ZIP из GitHub release **v1.8.1** (сборка workflow на Linux). Локальная сборка на Windows может отличаться только CRLF/LF и иметь другой SHA.

## 2. Загрузить пакет и заполнить карточку

1. Открыть Chrome Web Store Developer Dashboard → LastSticker Customizer.
2. Убедиться, что на публикации **1.8.0**, а черновик пуст (или это предыдущая загрузка 1.8.1).
3. В разделе **Упаковка** загрузить `laststicker-search-1.8.1.zip` и проверить, что черновик — **1.8.1**.
4. В поле **What's new** вставить `store/whats-new-1.8.1.txt`.
5. Описание, скриншоты, промо, политику и Privacy practices не трогать: по сравнению с 1.8.0 они не менялись.
6. Сохранить черновик.
7. **Не отправлять на проверку** до отдельного согласования.

## 3. После публикации

- Проверить, что Chrome предлагает обновление 1.8.0 → 1.8.1 и что после обновления открывается экран «Что нового» с карточкой «Красный «!» больше не залипает».
- Проверить, что бейдж «!» пропадает с иконки без перезагрузки расширения: выключить и включить мастер-переключатель или дождаться завершения очередной индексации.
- Проверить, что после автообновления индекса и перезапуска Chrome бейдж не появляется.
- Обновить `README.md`: «В магазине доступна версия **1.8.1**».
- Убедиться, что у пользователей с 1.8.0 на месте индекс и настройки.

## 4. Откат

- Прежний ZIP: `laststicker-search-1.8.0.zip` из релиза v1.8.0.
- Откат безопасен: формат `chrome.storage.local`, `chrome.storage.session` и IndexedDB не менялся, набор разрешений тот же.
