# Презентация «Сатылы»

Готовый файл — `presentation.pdf` в корне репозитория: 10 слайдов 16:9, открывается на телефоне и в WhatsApp.
Ссылка без входа: https://alikhananarbekov-blip.github.io/satyly/presentation.pdf

Исходник — `slides.html` в этой папке, картинки — `img/`: скриншоты сайта с телефона и QR-код ссылки на сайт. Все цифры и цитаты взяты из `README.md` и `docs/journals.md`, у каждой цифры на слайде указан источник.

## Что дописать, когда будут данные
- **Слайд 7 «Метрика»:** в пунктирных блоках «До сайта» и «После» поставить цифры опроса школьников.
- **Слайд 8 «Тестирование»:** в блоках «Раунд 1» и «Раунд 2» указать успех по задачам, время и SUS из `docs/journals.md`.
- **Слайд 10:** партнёра пилота (если появится) и имена или роли команды.
- **Слайд 2:** цифру из своего опроса школьников Актобе.

## Как пересобрать PDF (Windows, Edge, PowerShell)
Запускать из корня репозитория:
```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --no-pdf-header-footer --allow-file-access-from-files --print-to-pdf="$PWD\presentation.pdf" "file:///$PWD/presentation/slides.html"
```
Размер страницы задаёт сам файл (1280×720), поля не нужны. Если Edge уже открыт и PDF не появился, добавьте `--user-data-dir="$env:TEMP\satyly-pdf"`.
