# Ядро «Накидки» для Aftertime

- Джерело: https://github.com/crimsongoldteam/md_design, тег `v0.16.5` (коміт `ee28f4e`), ліцензія MIT (`LICENSE-md_design.md`, автор - Zherebtsov Nikita).
- Що взято: `lib/` без редактора Monaco, вікон і ШІ - лексер і парсер (chevrotain), модель елементів, форматування, експорт у JSON, який читає обробка «Накидка» в 1С.
- Вхідна точка збірки: `aftertimeCore.ts.txt` (у клоні - `lib/aftertimeCore.ts`): `parseForm(text, format) -> {text, model, json, error}`.
- Правка: `ukrainian-letters.patch` - лексер не знав літер `і ї є ґ` і апострофа, тож «Клієнт» ставав «Клнт». Тести «Накидки» (99) з правкою проходять.

## Як перезібрати

```bash
git clone --depth 1 --branch v0.16.5 https://github.com/crimsongoldteam/md_design.git
cd md_design
git apply <цей каталог>/ukrainian-letters.patch
cp <цей каталог>/aftertimeCore.ts.txt lib/aftertimeCore.ts
npm install --ignore-scripts
npx vitest run tests --coverage.enabled=false
```

`vite.config.aftertime.ts` у корені клону:

```ts
import { defineConfig } from "vite"
import * as path from "path"
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "lib"), "@assets": path.resolve(__dirname, "assets") } },
  build: { outDir: "dist-aftertime", emptyOutDir: true, minify: true, sourcemap: false, target: "es2020",
    lib: { entry: path.resolve(__dirname, "lib/aftertimeCore.ts"), formats: ["es"], fileName: () => "nakidka-core.js" } },
})
```

```bash
npx vite build --config vite.config.aftertime.ts
```

Скопіювати `dist-aftertime/nakidka-core.js` сюди й додати на початок банер ліцензії (як у поточному файлі). Розмір ~430 КБ (gzip ~95 КБ); завантажується лише з вкладкою «Макети» (окремий chunk).
